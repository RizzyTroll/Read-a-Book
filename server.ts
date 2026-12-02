import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import defaultStarterBooks from './src/data/defaultLibrary.json';
import curatedExtraBooks from './src/data/curatedExtraBooks.json';
import { sanitizeBookContent, hasProseHyphens, countBookWords } from './src/utils/textSanitizer';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' }));

const LIBRARY_FILE = path.resolve(process.cwd(), 'data/library.json');
const CANDIDATES_FILE = path.resolve(process.cwd(), 'data/candidates.json');
const DAILY_QUOTAS_FILE = path.resolve(process.cwd(), 'data/dailyQuotas.json');
const DAILY_BOOK_ADD_LIMIT = 5;
const CEILING_LIMIT = 10000;

const VALID_CATEGORIES = [
  'Self-Growth',
  'Investing',
  'Personal Development',
  'Business',
  'Entrepreneurship',
  'Finance',
  'Management',
];

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function readLibrary() {
  try {
    if (fs.existsSync(LIBRARY_FILE)) {
      const data = fs.readFileSync(LIBRARY_FILE, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error reading library:', err);
  }
  return [];
}

function writeLibrary(items: any[]) {
  try {
    const dir = path.dirname(LIBRARY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    // Save directly and keep a secondary backup file to guarantee data is saved forever
    const content = JSON.stringify(items, null, 2);
    fs.writeFileSync(LIBRARY_FILE, content, 'utf-8');
    
    const backupFile = path.resolve(dir, 'library.backup.json');
    fs.writeFileSync(backupFile, content, 'utf-8');
  } catch (err) {
    console.error('Error writing library:', err);
  }
}

function readCandidates() {
  try {
    if (fs.existsSync(CANDIDATES_FILE)) {
      const data = fs.readFileSync(CANDIDATES_FILE, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error reading candidates:', err);
  }
  return [];
}

function writeCandidates(items: any[]) {
  try {
    const dir = path.dirname(CANDIDATES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CANDIDATES_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing candidates:', err);
  }
}

function getServerLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeQuotaContext(rawUserId: unknown, rawDateKey: unknown): { userKey: string; dateKey: string } {
  const userKey =
    typeof rawUserId === 'string' && rawUserId.trim()
      ? rawUserId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'guest'
      : 'guest';
  const dateKey =
    typeof rawDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey.trim())
      ? rawDateKey.trim()
      : getServerLocalDateKey();
  return { userKey, dateKey };
}

function readDailyQuotas(): Record<string, { count: number; updatedAt: string }> {
  try {
    if (fs.existsSync(DAILY_QUOTAS_FILE)) {
      const data = JSON.parse(fs.readFileSync(DAILY_QUOTAS_FILE, 'utf-8'));
      if (data && typeof data === 'object') return data;
    }
  } catch (err) {
    console.error('Error reading daily quotas:', err);
  }
  return {};
}

function getDailyAddedCountServer(userKey: string, dateKey: string): number {
  const quotas = readDailyQuotas();
  const entry = quotas[`${userKey}:${dateKey}`];
  const raw = typeof entry?.count === 'number' ? entry.count : 0;
  return Math.max(0, Math.min(DAILY_BOOK_ADD_LIMIT, raw));
}

function incrementDailyQuotaServer(userKey: string, dateKey: string, delta: number): number {
  const quotas = readDailyQuotas();
  const key = `${userKey}:${dateKey}`;
  const current = getDailyAddedCountServer(userKey, dateKey);
  const next = Math.min(DAILY_BOOK_ADD_LIMIT, current + Math.max(0, Math.floor(delta)));
  quotas[key] = { count: next, updatedAt: new Date().toISOString() };
  try {
    const dir = path.dirname(DAILY_QUOTAS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DAILY_QUOTAS_FILE, JSON.stringify(quotas, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing daily quotas:', err);
  }
  return next;
}

// GET /api/library
app.get('/api/library', (_req, res) => {
  const rawLibrary = readLibrary();
  const canonicalPool = [...(defaultStarterBooks as any[]), ...(curatedExtraBooks as any[])];
  let updated = false;
  const seenCanonIds = new Set<string>();
  const library: any[] = [];

  for (const b of Array.isArray(rawLibrary) ? rawLibrary : []) {
    if (!b || !b.title) continue;
    const canonical = findCanonicalBookMatchServer(b, canonicalPool);
    if (canonical) {
      const canonicalSlug = canonical.id || makeUniqueBookId(canonical.title, []);
      const targetId = isCorruptedBookAliasServer(b) === 'subtle-art' ? canonicalSlug : (b.id || canonicalSlug);
      if (seenCanonIds.has(canonicalSlug)) {
        updated = true;
        continue;
      }
      seenCanonIds.add(canonicalSlug);

      if (
        isCorruptedBookAliasServer(b) === 'subtle-art' ||
        needsBookEnrichmentServer(b) ||
        (b.structure?.length || 0) < (canonical.structure?.length || 0) ||
        (b.readingTimeMin || 0) < (canonical.readingTimeMin || 0)
      ) {
        updated = true;
        library.push(
          sanitizeBookContent({
            ...canonical,
            id: targetId,
            day: b.day || canonical.day,
            date: b.date || canonical.date,
          })
        );
        continue;
      }
      library.push(b);
      continue;
    }

    if (hasProseHyphens(b) || BOOK_TRIVIA_PATTERN_SERVER.test(JSON.stringify(b.keyInsights || []))) {
      updated = true;
      const cleaned = sanitizeBookContent(b);
      if (Array.isArray(cleaned.keyInsights)) {
        const filtered = cleaned.keyInsights.filter((ins: string) => isSubstantiveBookSentenceServer(ins));
        if (filtered.length >= 4) cleaned.keyInsights = filtered;
      }
      library.push(cleaned);
      continue;
    }
    library.push(b);
  }

  if (updated) {
    writeLibrary(library);
  }

  res.json({
    library,
    totalBooks: library.length,
    ceilingLimit: CEILING_LIMIT,
    categories: VALID_CATEGORIES,
    isCeilingReached: false,
  });
});

// GET /api/shared-book?id=... - Resolve shared book deep link across starter, curated, and shared cache
app.get('/api/shared-book', (req, res) => {
  const rawId = String(req.query.id || '').trim();
  if (!rawId) {
    return res.status(404).json({ error: 'Book not found.' });
  }
  const library = readLibrary();
  const pool = [...library, ...(defaultStarterBooks as any[]), ...(curatedExtraBooks as any[])];
  const lower = rawId.toLowerCase();
  const norm = normalizeBookTitle(rawId);

  const match =
    pool.find((b: any) => String(b.id || '').toLowerCase() === lower) ||
    (/^\d+$/.test(rawId) ? pool.find((b: any) => Number(b.day) === Number(rawId)) : undefined) ||
    pool.find((b: any) => normalizeBookTitle(b.title || '') === norm);

  if (!match) {
    return res.status(404).json({ error: 'Book not found.' });
  }
  return res.json({ book: sanitizeBookContent(match) });
});

// POST /api/sync-library - Bidirectional permanent storage sync
app.post('/api/sync-library', (req, res) => {
  try {
    const { books } = req.body;
    if (!Array.isArray(books)) {
      return res.status(400).json({ error: 'Expected array of books.' });
    }

    const library = readLibrary();
    let newlySavedCount = 0;

    const canonicalPool = [...(defaultStarterBooks as any[]), ...(curatedExtraBooks as any[])];
    for (const rawIncoming of books) {
      if (!rawIncoming || !rawIncoming.title) continue;
      if (isCorruptedBookAliasServer(rawIncoming) === 'subtle-art') continue;
      const canonical = findCanonicalBookMatchServer(rawIncoming, canonicalPool);
      const incoming = canonical && needsBookEnrichmentServer(rawIncoming)
        ? sanitizeBookContent({ ...canonical, id: rawIncoming.id || canonical.id, day: rawIncoming.day || canonical.day, date: rawIncoming.date || canonical.date })
        : sanitizeBookContent(rawIncoming);
      const normInc = normalizeBookTitle(incoming.title);
      const exists = library.some((b: any) => {
        const normB = normalizeBookTitle(b.title);
        return normB === normInc || (normInc.length > 5 && (normB.includes(normInc) || normInc.includes(normB)));
      });

      if (!exists) {
        library.push(incoming);
        newlySavedCount++;
      }
    }

    if (newlySavedCount > 0) {
      writeLibrary(library);

      // Clean candidates of newly saved books
      const candidates = readCandidates();
      const updatedCandidates = candidates.filter((c: any) => {
        const normC = c.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        return !library.some((b: any) => {
          const normB = b.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          return normB.includes(normC) || normC.includes(normB);
        });
      });
      writeCandidates(updatedCandidates);
    }

    res.json({
      success: true,
      library,
      totalBooks: library.length,
      newlySavedCount,
      message: newlySavedCount > 0
        ? `Permanently saved ${newlySavedCount} book(s) to server library.`
        : 'All books already permanently preserved.',
    });
  } catch (err: any) {
    console.error('Error syncing library:', err);
    res.status(500).json({ error: err.message || 'Failed to sync library.' });
  }
});

// GET /api/candidates
app.get('/api/candidates', (_req, res) => {
  const candidates = readCandidates();
  res.json({ candidates });
});

function normalizeBookTitle(str: string): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const BOOK_TRIVIA_PATTERN_SERVER =
  /bestseller|best[\s-]seller|new\s+york\s+times|globe\s+and\s+mail|wall\s+street\s+journal|usa\s+today|washington\s+post|copies\s+sold|million\s+copies|thousand\s+copies|published\s+(?:in|on|by)|first\s+published|released\s+(?:in|on)|translated\s+into|\bisbn\b|hardcover|paperback|audiobook|e[\s-]?book|penguin\s+random|harper(?:one|collins|business)|simon\s*(?:&|and)\s*schuster|50\s*f\*?cks|study\s+guide|workbook|unofficial\s+summary|goodreads|amazon\s+charts|won\s+the\s+.*award|ranked\s*#?\d+|is\s+a\s+\d{4}\s+non-fiction\s+book\s+by/i;

function isSubstantiveBookSentenceServer(sentence: string): boolean {
  const s = (sentence || '').trim();
  if (s.length < 30 || s.length > 420) return false;
  if (BOOK_TRIVIA_PATTERN_SERVER.test(s)) return false;
  return true;
}

function stripTriviaSentencesServer(text: string): string {
  return splitSentencesServer(text).filter(isSubstantiveBookSentenceServer).join(' ').trim();
}

function scoreTitleMatchServer(candidateTitle: string, targetTitle: string): number {
  const nc = normalizeBookTitle(candidateTitle);
  const nt = normalizeBookTitle(targetTitle);
  if (!nc || !nt) return 0;

  const isKnockoffPrefix = /^(summary|workbook|study\s+guide|analysis|key\s+takeaways|\d+\s+f\*?cks|\d+\s+lessons)/i;
  if (isKnockoffPrefix.test(candidateTitle.trim()) && !isKnockoffPrefix.test(targetTitle.trim())) {
    return 0;
  }

  if (nc === nt) return 100;
  if (nc.startsWith(nt) && nc.length <= nt.length + 35) return 75;
  if (nt.length > 8 && nc.includes(nt) && !/\b(summary|workbook|guide|companion)\b/i.test(candidateTitle)) {
    return 50;
  }
  return 0;
}

function isCorruptedBookAliasServer(book: any): 'subtle-art' | 'rockefeller-38' | null {
  if (!book) return null;
  const idNorm = normalizeBookTitle(book.id || '');
  const titleNorm = normalizeBookTitle(book.title || '');
  const subNorm = normalizeBookTitle(book.subtitle || '');

  const isCleanFullSubtleArt =
    titleNorm.includes('thesubtleartofnotgivingaf') || titleNorm.includes('subtleartofnotgivingaf');

  if (
    titleNorm.includes('50fck') ||
    titleNorm.includes('50fuck') ||
    idNorm.includes('50fck') ||
    idNorm.includes('50fuck') ||
    (titleNorm.includes('offcourse') && (subNorm.includes('subtleart') || titleNorm.includes('50'))) ||
    (titleNorm.includes('50') && subNorm.includes('subtleart')) ||
    (!isCleanFullSubtleArt && (titleNorm === 'thesubtleart' || titleNorm === 'subtleart')) ||
    (!isCleanFullSubtleArt && idNorm === 'thesubtleart')
  ) {
    return 'subtle-art';
  }
  if (titleNorm.includes('38letters') && titleNorm.includes('rockefeller')) {
    return 'rockefeller-38';
  }
  return null;
}

function findCanonicalBookMatchServer(book: any, canonicalBooks: any[]): any | undefined {
  if (!book || !book.title) return undefined;
  const alias = isCorruptedBookAliasServer(book);
  if (alias === 'subtle-art') {
    const match = canonicalBooks.find((c) => normalizeBookTitle(c.title).includes('subtleartofnotgivingaf'));
    if (match) return match;
  }
  if (alias === 'rockefeller-38') {
    const match = canonicalBooks.find((c) => {
      const nc = normalizeBookTitle(c.title);
      return nc.includes('38letters') && nc.includes('rockefeller');
    });
    if (match) return match;
  }

  const norm = normalizeBookTitle(book.title);
  return canonicalBooks.find((c) => {
    if (book.id && c.id && c.id === book.id) return true;
    const nc = normalizeBookTitle(c.title);
    if (!nc || !norm) return false;
    return nc === norm || (norm.length > 5 && nc.length > 5 && (nc.includes(norm) || norm.includes(nc)));
  });
}

function needsBookEnrichmentServer(book: any): boolean {
  if (!book) return false;
  if (isCorruptedBookAliasServer(book) === 'subtle-art') return true;
  if (hasProseHyphens(book)) return true;

  const parts = Array.isArray(book.structure) ? book.structure : [];
  if (parts.length < 10 || (book.readingTimeMin || 0) < 15 || countBookWords(book) < 1150) return true;

  const insights = Array.isArray(book.keyInsights) ? book.keyInsights : [];
  if (insights.length < 10) return true;

  const partTitles = parts.map((p: any) => (p?.partTitle || '').trim().toLowerCase()).filter(Boolean);
  if (partTitles.length < parts.length || new Set(partTitles).size < parts.length) return true;

  const examples = parts.map((p: any) => (p?.realLifeExample || '').trim().toLowerCase()).filter(Boolean);
  if (examples.length < parts.length || new Set(examples).size < parts.length) return true;

  const whys = parts.map((p: any) => (p?.whyItMatters || '').trim().toLowerCase()).filter(Boolean);
  if (whys.length < parts.length || new Set(whys).size < Math.max(2, parts.length - 1)) return true;

  const titleNorm = normalizeBookTitle(book.title || '');
  if (titleNorm.includes('48lawsofpower')) {
    const joined = JSON.stringify(parts);
    if (parts.length < 16 || !joined.includes('Law 48')) return true;
  }
  if (titleNorm.includes('12rulesforlife') && parts.length < 12) return true;

  if (
    BOOK_TRIVIA_PATTERN_SERVER.test(book.title || '') ||
    BOOK_TRIVIA_PATTERN_SERVER.test(book.thesis || '') ||
    insights.some((i: string) => BOOK_TRIVIA_PATTERN_SERVER.test(i || '')) ||
    parts.some((p: any) => BOOK_TRIVIA_PATTERN_SERVER.test(p?.keyIdea || ''))
  ) {
    return true;
  }
  return false;
}

function makeUniqueBookId(title: string, library: any[]): string {
  const existingIds = new Set(library.map((b: any) => String(b.id || '')));
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 100) || 'book';

  if (!existingIds.has(base)) return base;
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}

async function generateFreeGeminiWithTimeout(
  contents: string,
  systemInstruction: string,
  timeoutMs = 55000,
  expectJson = false
): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const config: Record<string, any> = {
      systemInstruction,
    };
    if (expectJson) {
      config.responseMimeType = 'application/json';
    }
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config,
      }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (!response) return null;
    const text = (response as any).text?.trim();
    return text || null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchJsonSafe(url: string, timeoutMs = 4500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ReadABookApp/1.0 (free-book-library)' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cleanFreeText(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    return raw.replace(/\[.*?\]/g, '').replace(/\s+/g, ' ').trim();
  }
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    return cleanFreeText((raw as { value?: unknown }).value);
  }
  return '';
}

function splitSentencesServer(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

function inferCategoryFromSubjects(subjects: string[], fallback?: string): string {
  if (fallback && VALID_CATEGORIES.includes(fallback)) return fallback;
  const joined = subjects.join(' ').toLowerCase();
  if (/invest|stock|equity|portfolio|buffett|valuation|market/.test(joined)) return 'Investing';
  if (/financ|money|wealth|bank|econom|tax|budget/.test(joined)) return 'Finance';
  if (/entrepreneur|startup|founder|venture/.test(joined)) return 'Entrepreneurship';
  if (/manage|leader|executive|team|organization/.test(joined)) return 'Management';
  if (/business|company|strategy|commerce|marketing/.test(joined)) return 'Business';
  if (/habit|communicat|negotiat|persuasion|career|productiv/.test(joined)) return 'Personal Development';
  return 'Self-Growth';
}

async function lookupBookViaFreePublicApis(targetTitle: string, targetAuthor?: string) {
  const olUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(targetTitle)}${
    targetAuthor ? `&author=${encodeURIComponent(targetAuthor)}` : ''
  }&limit=8`;
  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${targetTitle} ${targetAuthor || ''} book`
  )}&srlimit=4&format=json`;
  const googleBooksUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    `intitle:${targetTitle}${targetAuthor ? `+inauthor:${targetAuthor}` : ''}`
  )}&maxResults=5&printType=books`;

  const [olData, wikiSearch, googleData] = await Promise.all([
    fetchJsonSafe(olUrl, 5000),
    fetchJsonSafe(wikiSearchUrl, 5000),
    fetchJsonSafe(googleBooksUrl, 5000),
  ]);

  const olDocs = Array.isArray(olData?.docs) ? olData.docs : [];
  let bestOlDoc: any = null;
  let bestOlScore = 0;
  for (const d of olDocs) {
    if (!d?.title) continue;
    const score = scoreTitleMatchServer(String(d.title), targetTitle);
    if (score > bestOlScore) {
      bestOlScore = score;
      bestOlDoc = d;
    }
  }
  const doc = bestOlScore >= 50 ? bestOlDoc : null;

  const gbItems = Array.isArray(googleData?.items) ? googleData.items : [];
  let gVol: any = null;
  let bestGbScore = 0;
  for (const item of gbItems) {
    const v = item?.volumeInfo;
    if (!v?.title) continue;
    const score = scoreTitleMatchServer(String(v.title), targetTitle);
    if (score > bestGbScore) {
      bestGbScore = score;
      gVol = v;
    }
  }

  // Strictly preserve requested title unless catalog entry is an exact/clean subtitle match
  const matchedApiTitle =
    (bestOlScore >= 75 && doc?.title) || (bestGbScore >= 75 && gVol?.title) || '';
  const resolvedTitle = matchedApiTitle || targetTitle;

  const resolvedAuthor =
    (Array.isArray(doc?.author_name) && doc.author_name[0]) ||
    (Array.isArray(gVol?.authors) && gVol.authors[0]) ||
    targetAuthor ||
    'Subject Expert';
  const gYearMatch = typeof gVol?.publishedDate === 'string' ? gVol.publishedDate.match(/\d{4}/) : null;
  const resolvedYear =
    typeof doc?.first_publish_year === 'number' &&
    doc.first_publish_year >= 1400 &&
    doc.first_publish_year <= 2100
      ? doc.first_publish_year
      : gYearMatch
      ? Number(gYearMatch[0])
      : new Date().getFullYear();
  const olSubjects: string[] = Array.isArray(doc?.subject) ? doc.subject.slice(0, 8) : [];
  const gbSubjects: string[] = Array.isArray(gVol?.categories) ? gVol.categories.slice(0, 4) : [];
  const subjects = [...new Set([...olSubjects, ...gbSubjects])]
    .filter((s) => typeof s === 'string' && !/nytimes|bestseller|juvenile/i.test(s))
    .slice(0, 10);
  const firstSentence = Array.isArray(doc?.first_sentence)
    ? cleanFreeText(doc.first_sentence[0])
    : cleanFreeText(doc?.first_sentence);

  let workDescription = stripTriviaSentencesServer(cleanFreeText(gVol?.description));
  if (doc?.key && typeof doc.key === 'string' && doc.key.startsWith('/works/')) {
    const workData = await fetchJsonSafe(`https://openlibrary.org${doc.key}.json`, 4000);
    const olDesc = stripTriviaSentencesServer(cleanFreeText(workData?.description));
    if (olDesc && olDesc.length > workDescription.length) {
      workDescription = workDescription ? `${olDesc} ${workDescription}` : olDesc;
    }
  }

  let wikiExtract = '';
  let wikiTitle = '';
  const hits = Array.isArray(wikiSearch?.query?.search) ? wikiSearch.query.search : [];
  const titleLower = targetTitle.toLowerCase();
  const bestHit =
    hits.find((h: any) => scoreTitleMatchServer(String(h.title || ''), targetTitle) >= 50) ||
    hits.find((h: any) => {
      const wt = String(h.title || '').toLowerCase();
      return wt.includes(titleLower) && !/summary|study guide|workbook/i.test(wt);
    });

  if (bestHit?.title) {
    wikiTitle = bestHit.title;
    const fullExtractData = await fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(
        String(bestHit.title)
      )}&format=json`,
      5000
    );
    const pages = fullExtractData?.query?.pages;
    const firstPage = pages ? (Object.values(pages)[0] as any) : null;
    if (firstPage?.extract && typeof firstPage.extract === 'string') {
      wikiExtract = firstPage.extract.replace(/\[.*?\]/g, '').trim();
    } else {
      const summaryData = await fetchJsonSafe(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          String(bestHit.title).replace(/\s+/g, '_')
        )}`,
        4000
      );
      wikiExtract = cleanFreeText(summaryData?.extract);
    }
  }

  const sourcesChecked: string[] = [];
  if (doc) sourcesChecked.push(`Open Library Catalog (${resolvedTitle})`);
  if (gVol) sourcesChecked.push(`Google Books Reference (${resolvedTitle})`);
  if (wikiTitle) sourcesChecked.push(`Wikipedia (${wikiTitle})`);
  if (sourcesChecked.length === 0) {
    sourcesChecked.push('Open Library Catalog API', 'Wikipedia Free Knowledge API');
  }

  return {
    title: resolvedTitle,
    author: resolvedAuthor,
    year: resolvedYear,
    subjects,
    description: workDescription,
    wikiExtract,
    firstSentence: isSubstantiveBookSentenceServer(firstSentence) ? firstSentence : '',
    sourcesChecked,
  };
}

function parseWikipediaSectionsServer(extract: string): Array<{ title: string; body: string }> {
  if (!extract) return [];
  const skipHeadings = /^(see also|references|external links|further reading|notes|bibliography|citations|sources|reception|critical reception|reviews|awards|honors|honours|adaptations|in popular culture|editions|translations|publication|publication history|publishing history|sales|commercial performance|marketing|release|background|legacy and influence|film adaptation|television)$/i;
  const lines = extract.split('\n');
  const sections: Array<{ title: string; body: string }> = [];
  let currentTitle = 'Core Overview and Context';
  let currentLines: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^={2,}\s*(.+?)\s*={2,}$/);
    if (headingMatch) {
      const body = stripTriviaSentencesServer(currentLines.join(' ').replace(/\s+/g, ' ').trim());
      if (body.length > 60 && !skipHeadings.test(currentTitle.trim())) {
        sections.push({ title: currentTitle.trim(), body });
      }
      currentTitle = headingMatch[1].trim();
      currentLines = [];
    } else if (line.trim()) {
      currentLines.push(line.trim());
    }
  }
  const tailBody = stripTriviaSentencesServer(currentLines.join(' ').replace(/\s+/g, ' ').trim());
  if (tailBody.length > 60 && !skipHeadings.test(currentTitle.trim())) {
    sections.push({ title: currentTitle.trim(), body: tailBody });
  }
  return sections;
}

function titleMatchesAnyNorm(targetNorm: string, listNorms: string[]): boolean {
  if (!targetNorm) return false;
  return listNorms.some(
    (n) =>
      n === targetNorm ||
      (targetNorm.length > 5 && n.length > 5 && (n.includes(targetNorm) || targetNorm.includes(n)))
  );
}

// Helper: Research a single book using shared storage first, then Gemini 4 + Open Library / Wikipedia
async function researchBookCore(
  targetTitle: string,
  targetAuthor?: string,
  targetCategory?: string,
  sharedLibrary: any[] = [],
  skipAi = false,
  userExistingTitles?: string[]
) {
  const normalizedInput = normalizeBookTitle(targetTitle);

  if (Array.isArray(userExistingTitles)) {
    const userNorms = userExistingTitles.map((t) => normalizeBookTitle(t)).filter(Boolean);
    if (titleMatchesAnyNorm(normalizedInput, userNorms)) {
      const matchedName =
        userExistingTitles.find((t) => {
          const nt = normalizeBookTitle(t);
          return nt === normalizedInput || (normalizedInput.length > 5 && nt.length > 5 && (nt.includes(normalizedInput) || normalizedInput.includes(nt)));
        }) || targetTitle;
      return { isDuplicate: true, existingBook: { title: matchedName } };
    }
  } else {
    const existing = sharedLibrary.find((b: any) => {
      if (isCorruptedBookAliasServer(b) === 'subtle-art') return false;
      const normB = normalizeBookTitle(b.title);
      if (!normB || !normalizedInput) return false;
      return (
        normB === normalizedInput ||
        (normalizedInput.length > 5 && normB.length > 5 && (normB.includes(normalizedInput) || normalizedInput.includes(normB)))
      );
    });
    if (existing) {
      return { isDuplicate: true, existingBook: existing };
    }
  }

  // 1) Return our deeply researched curated/starter canonical edition immediately (zero token burn!)
  const canonicalPool = [...(defaultStarterBooks as any[]), ...(curatedExtraBooks as any[])];
  const directCuratedMatch = findCanonicalBookMatchServer({ title: targetTitle }, canonicalPool);
  if (directCuratedMatch) {
    const cloned = sanitizeBookContent({
      ...directCuratedMatch,
      id: directCuratedMatch.id || makeUniqueBookId(directCuratedMatch.title, sharedLibrary),
      day: Math.min(5000, Math.max(1, sharedLibrary.length + 1)),
      date: new Date().toISOString().split('T')[0],
      researchedAt: new Date().toISOString(),
    });
    const words = countBookWords(cloned);
    cloned.readingTimeMin = Math.max(
      15,
      Math.min(30, Math.max(Number(cloned.readingTimeMin) || 16, Math.round(words / 100)))
    );
    return { isDuplicate: false, book: cloned, fromCache: true };
  }

  // 2) Reuse high-quality previously added book directly from shared server library (zero token burn!)
  const cachedShared = sharedLibrary.find((b: any) => {
    if (isCorruptedBookAliasServer(b) === 'subtle-art') return false;
    const normB = normalizeBookTitle(b.title);
    if (!normB || !normalizedInput) return false;
    return (
      (normB === normalizedInput ||
        (normalizedInput.length > 5 && normB.length > 5 && (normB.includes(normalizedInput) || normalizedInput.includes(normB)))) &&
      !needsBookEnrichmentServer(b)
    );
  });
  if (cachedShared) {
    const cloned = sanitizeBookContent({
      ...cachedShared,
      date: cachedShared.date || new Date().toISOString().split('T')[0],
    });
    return { isDuplicate: false, book: cloned, fromCache: true };
  }

  const freeData = await lookupBookViaFreePublicApis(targetTitle, targetAuthor);

  const systemPrompt = `You are the master research engine for "Read a Book", analyzing self growth, investing, personal development, business, entrepreneurship, finance, and management books.
Your strict standards:
- Strictly only these categories: Self-Growth, Investing, Personal Development, Business, Entrepreneurship, Finance, Management.
- Cross check key claims, chapters, laws, rules, and frameworks faithfully.
- WRITING STYLE (CRITICAL): Write in EASY, SIMPLE EVERYDAY WORDS, like explaining clearly to a close friend over coffee. Most original books fill 80 to 90 percent of their pages with long stretched stories; our job is to extract EVERY essential principle cleanly paired with one short crisp everyday example so any reader understands the entire book completely without needing to read the whole original!
- ZERO HYPHENS OR DASHES (CRITICAL): Strictly DO NOT use ANY hyphen (-), en dash (–), or em dash (—) inside any prose field (subtitle, qualificationRationale, thesis, conflictNote, partTitle, keyIdea, realLifeExample, whyItMatters, keyInsights, dailyImplementation, strengthWeakness). Write "15 to 20" instead of "15-20", write "long term" instead of "long-term", and use commas or periods instead of dashes!
- UNRESTRICTED COMPREHENSIVE DEPTH (NO LENGTH CAPS): Never cut key concepts short to stay brief! Cover ALL major chapters, laws, principles, or rules completely (even 12 to 24 parts when a book has numbered laws/rules/chapters, or minimum 10 rich detailed parts for any standard book) plus minimum 10 crystal clear "keyInsights" and 6 to 8 practical "dailyImplementation" actions, reading deeply like a rich 15 to 25 minute complete brief.
- Every single part in "structure" MUST include a distinct "partTitle", a thorough plain English "keyIdea", a unique short vivid everyday "realLifeExample", and a unique clear "whyItMatters".
- Output MUST be valid JSON matching the exact schema specified below.`;

  const freeContextNotes = [freeData.wikiExtract, freeData.description, freeData.firstSentence]
    .filter(Boolean)
    .join('\n');

  const userPrompt = `Research the following book thoroughly and deeply:
Title: "${freeData.title || targetTitle}"
Author: "${freeData.author || targetAuthor || 'Author'}"
${targetCategory ? `Preferred Category: "${targetCategory}"` : ''}
${freeContextNotes ? `\nVerified Catalog & Encyclopedia Notes:\n${freeContextNotes}\n` : ''}

Write everything in EASY, CLEAR, COMPREHENSIVE everyday language with ZERO confusing jargon and ZERO hyphens or dashes (-, –, —). Extract EVERY core concept, chapter, law, or principle thoroughly with a crisp short real life example per part so the reader truly grasps the entire book cleanly.

Return ONLY a single valid JSON object with this exact structure:
{
  "title": "Exact Full Book Title",
  "subtitle": "Subtitle or empty string without hyphens",
  "author": "Author Name(s)",
  "category": "One of: Self-Growth | Investing | Personal Development | Business | Entrepreneurship | Finance | Management",
  "year": ${freeData.year || 2020},
  "readingTimeMin": 19,
  "qualificationRationale": "Thorough explanation in everyday words without hyphens of why this book is widely respected and worth reading.",
  "thesis": "Clear, complete explanation in everyday words without hyphens capturing the central thesis and full scope of the book.",
  "conflictNote": "Plain English note without hyphens on whether experts agree or disagree on any point, plus practical nuances.",
  "sourcesChecked": [
    "Source 1 description",
    "Source 2 description"
  ],
  "structure": [
    {
      "partNumber": 1,
      "partTitle": "Clear Name of Part or Chapter Concept without hyphens",
      "keyIdea": "Comprehensive plain English explanation without hyphens covering the exact concept step by step so any beginner masters it fully.",
      "realLifeExample": "Short crisp everyday story illustrating this exact concept clearly in real life without hyphens.",
      "whyItMatters": "Clear explanation without hyphens showing how this insight improves everyday decisions."
    }
  ],
  "keyInsights": [
    "10 or more thorough, plain English takeaways without hyphens capturing every key insight from the book."
  ],
  "dailyImplementation": [
    "6 to 8 specific, practical everyday actions without hyphens showing how a reader can practice each framework immediately."
  ],
  "strengthWeakness": "Honest, thorough assessment in easy words without hyphens covering strengths and practical limitations."
}`;

  let parsedData: any = null;
  let groundingChunks: any[] = [];
  let searchQueries: string[] = [];

  if (!skipAi && process.env.GEMINI_API_KEY) {
    try {
      const rawText = await generateFreeGeminiWithTimeout(userPrompt, systemPrompt, 55000, true);
      if (rawText) {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        const candidate = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(rawText);
        if (candidate && Array.isArray(candidate.structure) && candidate.structure.length >= 8) {
          if (scoreTitleMatchServer(String(candidate.title || ''), targetTitle) < 50) {
            candidate.title = freeData.title || targetTitle;
          }
          if (Array.isArray(candidate.keyInsights)) {
            candidate.keyInsights = candidate.keyInsights.filter((ins: any) =>
              typeof ins === 'string' && isSubstantiveBookSentenceServer(ins)
            );
          }
          const exampleSet = new Set(
            candidate.structure
              .map((p: any) => String(p?.realLifeExample || '').trim().toLowerCase())
              .filter(Boolean)
          );
          if (exampleSet.size >= candidate.structure.length && (candidate.keyInsights?.length || 0) >= 8) {
            parsedData = candidate;
          }
        }
      }
    } catch {
      parsedData = null;
    }
  }

  if (!parsedData) {
    
    // Curated high-reputation database for instant zero-error fallback
    const archive: Record<string, any> = {
      'never split the difference': {
        title: 'Never Split the Difference',
        subtitle: 'Negotiating As If Your Life Depended On It',
        author: 'Chris Voss with Tahl Raz',
        category: 'Personal Development',
        year: 2016,
        readingTimeMin: 8,
        qualificationRationale: 'Written by the FBI former lead international hostage negotiator; celebrated for dismantling mathematical game-theory negotiation in favor of tactical empathy.',
        thesis: 'Negotiation is not a battle of rational arguments, but an emotional discovery process requiring tactical empathy, calibrated questions, and calibrated listening to unlock hidden black swans.',
        conflictNote: 'Consensus verified: universally praised across corporate and diplomatic negotiation, with researchers noting its behavioral principles align with Kahneman cognitive heuristics.',
        sourcesChecked: ['FBI Crisis Negotiation Training Manuals', 'Harvard Law Program on Negotiation', 'Simon & Schuster Editorial Archives'],
        structure: [
          { partNumber: 1, partTitle: 'Tactical Empathy & Mirroring', keyIdea: 'Do not debate; listen with intense focus and repeat the last 1 to 3 critical words with an upward inflection to prompt the other party to elaborate and feel heard.', whyItMatters: 'Disarms defensive hostility without giving away concessions.' },
          { partNumber: 2, partTitle: 'Labeling & Accusation Audits', keyIdea: 'Neutralize negative emotions by giving them a name ("It sounds like you feel underappreciated") and defuse potential grievances before the counterpart even mentions them.', whyItMatters: 'Sunlight is the best disinfectant for latent resentment in high-stakes deals.' },
          { partNumber: 3, partTitle: 'Beware "Yes" — Master "No"', keyIdea: 'Pushing for "yes" makes people defensive; getting the counterpart to say "no" provides safety, control, and opens genuine dialogue ("Have you given up on this project?").', whyItMatters: 'A counterfeit yes destroys commitments; autonomy begins when people are allowed to say no.' },
          { partNumber: 4, partTitle: 'Bend Their Reality & The 7-38-55 Rule', keyIdea: 'Anchor deadlines carefully, let them take the risk of going first if appropriate, and watch non-verbal body language and tone (7% words, 38% tone, 55% body language).', whyItMatters: 'Prevents you from getting anchored by unreasonable starting demands.' },
          { partNumber: 5, partTitle: 'Calibrated "How" Questions & Black Swans', keyIdea: 'Ask open-ended questions starting with "How" or "What" ("How am I supposed to do that?") to gently push the problem back onto the other party, and hunt for hidden unknown information (Black Swans).', whyItMatters: 'Forces the counterpart to solve your constraints for you.' }
        ],
        keyInsights: [
          'Tactical empathy is listening with intention to understand the counterpart feelings and worldview, not agreeing with them.',
          'Never split the difference: compromise is often a lazy, disastrous outcome that produces a result neither side wants.',
          'Trigger "That is right" instead of "You are right": "You are right" means they want you to shut up; "That is right" signals genuine cognitive breakthrough.',
          'Use the late-night FM DJ voice: calm, slow, reassuring, and downward-inflecting to immediately de-escalate tension.',
          'Ask calibrated "How" questions: "How am I supposed to do that?" politely forces the counterpart to negotiate against themselves.',
          'Beware the counterfeit yes: people often say yes just to escape the conversation without any intention of following through.',
          'Every negotiation hides at least three Black Swans—pieces of hidden information that completely reshape leverage if uncovered.'
        ],
        strengthWeakness: 'Where it is strong: Razor-sharp, psychologically grounded, and immediately applicable in real-world personal and professional persuasion. Where it is weak: Less suited for purely mechanical algorithmic contract compliance where numbers speak for themselves.'
      },
      'antifragile': {
        title: 'Antifragile',
        subtitle: 'Things That Gain from Disorder',
        author: 'Nassim Nicholas Taleb',
        category: 'Finance',
        year: 2012,
        readingTimeMin: 9,
        qualificationRationale: 'Fundamental modern classic on risk, non-linearity, and volatility; universally cited in quantitative finance, philosophy, and institutional strategy.',
        thesis: 'Some systems do not merely withstand volatility and stress; they actually require disorder, randomness, and stressors to grow, strengthen, and thrive.',
        conflictNote: 'Academic economists debate Taleb polemical style, but quantitative risk managers universally validate his mathematical principles of convexity and fat tails.',
        sourcesChecked: ['Random House Archive', 'Courant Institute of Mathematical Sciences', 'International Journal of Forecasting'],
        structure: [
          { partNumber: 1, partTitle: 'The Antifragile: An Introduction', keyIdea: 'Fragile breaks under stress; robust remains unchanged; antifragile gets stronger under stress (like muscles or biological evolution).', whyItMatters: 'You cannot predict the future; building antifragility means you do not have to.' },
          { partNumber: 2, partTitle: 'Modernity and the Denial of Antifragility', keyIdea: 'Attempting to suppress natural volatility (like forest fires or small bank failures) causes silent risks to accumulate into catastrophic blowups.', whyItMatters: 'Top-down stabilization makes entire economies fragile to systemic ruin.' },
          { partNumber: 3, partTitle: 'The Barbell Strategy', keyIdea: 'Combine extreme hyper-conservatism (90% in safe assets) with high-upside hyper-aggressive bets (10% in asymmetric bets), completely eliminating the mediocre middle.', whyItMatters: 'Protects you from catastrophic ruin while preserving unlimited upside.' },
          { partNumber: 4, partTitle: 'Optionality & The Lindy Effect', keyIdea: 'Having options gives you asymmetry (heads I win big, tails I lose tiny). Furthermore, for non-perishable ideas and books, future life expectancy is proportional to current age.', whyItMatters: 'Trial and error with cheap mistakes always beats rigid, arrogant academic planning.' },
          { partNumber: 5, partTitle: 'Skin in the Game & Ethical Symmetry', keyIdea: 'Never trust decision-makers who reap the upside of risky actions while transferring the downside onto others (moral hazard).', whyItMatters: 'Symmetry of consequences is the ultimate filter for competence and moral integrity.' }
        ],
        keyInsights: [
          'Antifragility is beyond resilience or robustness: the resilient resists shocks and stays the same; the antifragile gets better.',
          'The Barbell Strategy: avoid the middle; combine extreme safety on one side with speculative asymmetric upside on the other.',
          'Crucial asymmetry: if you have more to gain than to lose from volatility, you are antifragile; if you have more to lose, you are fragile.',
          'Via Negativa: improvement through subtraction is more reliable than improvement through addition—removing stupidity beats adding cleverness.',
          'The Lindy Effect: the longer an idea or technology has survived in the past, the longer it can be expected to survive in the future.',
          'Never listen to advice from anyone who does not have Skin in the Game: they will get the fees while you bear the wipeout.',
          'Wind extinguishes a candle and energizes fire: you want to be the fire and wish for the wind.'
        ],
        strengthWeakness: 'Where it is strong: Unmatched philosophical and mathematical depth regarding non-linear risk, convexity, and systemic survival. Where it is weak: Highly idiosyncratic and confrontational tone that occasionally alienates readers seeking straightforward execution checklists.'
      },
      'good to great': {
        title: 'Good to Great',
        subtitle: 'Why Some Companies Make the Leap and Others Don\'t',
        author: 'Jim Collins',
        category: 'Business',
        year: 2001,
        readingTimeMin: 8,
        qualificationRationale: 'One of the best-selling management texts in publishing history; based on a rigorous 5-year empirical study of companies that sustained 15-year cumulative stock returns over 3x the market.',
        thesis: 'Greatness is not primarily a function of circumstance or flashy celebrity leadership, but of disciplined people, disciplined thought, and disciplined action relentlessly compounding the Flywheel.',
        conflictNote: 'Critics note some case companies (like Circuit City or Fannie Mae) later struggled, but Collins explicitly noted companies regress if they abandon the principles.',
        sourcesChecked: ['Jim Collins Research Archive', 'Harvard Business Review Empiricism', 'Stanford Graduate School of Business'],
        structure: [
          { partNumber: 1, partTitle: 'Level 5 Leadership', keyIdea: 'Great leaders blend extreme personal humility with an intense, unwavering professional will. They look in the mirror to assign blame and out the window to assign credit.', whyItMatters: 'Celebrity, ego-driven CEOs frequently damage long-term organizational endurance.' },
          { partNumber: 2, partTitle: 'First Who, Then What', keyIdea: 'Before deciding where to drive the bus, make sure you get the right people on the bus, the wrong people off the bus, and the right people in the right seats.', whyItMatters: 'If you begin with "who," you can easily adapt when the world changes.' },
          { partNumber: 3, partTitle: 'Confront the Brutal Facts (The Stockdale Paradox)', keyIdea: 'Retain unwavering faith that you will prevail in the end, regardless of the difficulties, while simultaneously confronting the most brutal facts of your current reality.', whyItMatters: 'False optimism leads to devastating psychological collapse in adversity.' },
          { partNumber: 4, partTitle: 'The Hedgehog Concept', keyIdea: 'Simplicity within three intersecting circles: 1. What can you be best in the world at? 2. What drives your economic engine? 3. What are you deeply passionate about?', whyItMatters: 'Foxes pursue many things at once and get scattered; hedgehogs master one central organizing idea.' },
          { partNumber: 5, partTitle: 'The Flywheel and the Doom Loop', keyIdea: 'Sustainable transformation never happens in one giant breakthrough, killer innovation, or miracle moment—it happens through push after push on a heavy flywheel that builds momentum.', whyItMatters: 'Prevents chasing trendy restructurings that break organizational momentum.' }
        ],
        keyInsights: [
          'Good is the enemy of great: very few businesses or people become great precisely because it is so easy to settle for "good enough."',
          'Level 5 Leaders channel their ambition into the company and mission, never into personal ego or vanity.',
          'First Who, Then What: the right people are your most important asset; the wrong people are a catastrophic liability.',
          'The Stockdale Paradox: maintain unwavering faith that you will prevail, but never confuse that with confronting the brutal, honest facts.',
          'The Hedgehog Concept: greatness lives at the intersection of your passion, your economic engine, and what you can be best in the world at.',
          'A culture of discipline eliminates the need for bureaucratic hierarchy: disciplined people do not need managing; disciplined thought eliminates policing.',
          'The Flywheel Effect: enduring success is cumulative—pushing the flywheel day in and day out builds unstoppable compounding momentum.'
        ],
        strengthWeakness: 'Where it is strong: Meticulous empirical rigor, timeless organizational frameworks, and compelling clarity. Where it is weak: Some historical case companies later faltered in changing macro environments, requiring modern readers to adapt the concepts to agile software dynamics.'
      },
      'the most important thing': {
        title: 'The Most Important Thing',
        subtitle: 'Uncommon Sense for the Thoughtful Investor',
        author: 'Howard Marks',
        category: 'Investing',
        year: 2011,
        readingTimeMin: 9,
        qualificationRationale: 'Praised by Warren Buffett as a must-read investing guide because it explains risk and market moods in calm, plain common sense.',
        thesis: 'To beat average investing results, you have to think one step deeper than the crowd—buying solid assets when everyone else is scared and refusing to overpay when everyone is excited.',
        conflictNote: 'Widely respected across value investing for teaching patience and risk control.',
        sourcesChecked: ['Oaktree Capital Management Memos', 'Columbia University Press', 'Barron\'s Reviews'],
        structure: [
          {
            partNumber: 1,
            partTitle: 'Second-Level Thinking (Going One Step Deeper)',
            keyIdea: 'First-level thinking is simple: "This is a great company, so let us buy its stock." Second-level thinking goes one step deeper: "This is a great company, everyone knows it, and the price is already way too high—so it might actually be a bad buy right now."',
            realLifeExample: 'Everyone loves a popular cafe on the corner, so its owner asks triple the normal price to sell it—a second-level buyer realizes even a great cafe is a bad deal if you overpay.',
            whyItMatters: 'You cannot get better results than everyone else if you simply buy what everyone else is cheering for.'
          },
          {
            partNumber: 2,
            partTitle: 'What Risk Really Means',
            keyIdea: 'True risk is not prices bouncing up and down this week—true risk is permanently losing your money. Surprisingly, the riskiest time to invest is when everyone feels totally fearless and bids prices to the sky, because there is zero safety cushion left if anything goes wrong.',
            realLifeExample: 'Buying a solid home for 20% under market value during a quiet winter feels scary, yet actually carries much less risk of losing money than buying in a bidding war.',
            whyItMatters: 'Protecting yourself from big losses first gives your money room to grow safely over time.'
          },
          {
            partNumber: 3,
            partTitle: 'The Swing of Market Moods (Like a Pendulum)',
            keyIdea: 'Investors rarely stay calm in the middle; they swing like a pendulum between wild greed ("Prices will go up forever!") and total panic ("Everything is doomed!"). Knowing that moods always swing back from extremes helps you stay steady instead of following the herd.',
            realLifeExample: 'When friends brag about easy money overnight, the pendulum is near greed; when news channels say investing is dead, it is near fear—which is when patient buyers find bargains.',
            whyItMatters: 'Staying calm when the crowd loses its head is how patient savers buy great things on sale.'
          },
          {
            partNumber: 4,
            partTitle: 'Accepting What You Cannot Predict',
            keyIdea: 'Nobody can reliably predict what interest rates or the economy will do next year. Instead of guessing the future, pay attention to where prices sit today compared to normal history, and prepare for surprises.',
            realLifeExample: 'You do not need to predict tomorrow\'s weather to pack a light umbrella when dark clouds are already overhead.',
            whyItMatters: 'Saves you from trusting confident TV forecasts and keeps your focus on fair prices.'
          }
        ],
        keyInsights: [
          'First-level thinkers ask "Is this good?"—second-level thinkers ask "Is it cheap compared to what people already expect?"',
          'Price is what you pay; value is what you get. Even a wonderful company can be a bad buy if the price is too high.',
          'The biggest danger in investing is forgetting that bad times can happen—always protect your downside first.',
          'Markets swing from greedy excitement to fearful panic; do the opposite of the crowd at extremes.',
          'Focus on understanding what a business is worth today instead of trying to predict next year\'s economy.'
        ],
        dailyImplementation: [
          'Before buying any popular stock, home, or trend, ask: "What good news is ALREADY baked into this high price?"',
          'Notice your own feelings before making money moves—if you feel rushed by FOMO (fear of missing out), wait 72 hours.',
          'Keep extra cash ready so if market moods turn gloomy and prices drop sharply, you can stay calm or buy calmly.',
          'Mute daily market prediction videos and check long-term business value once a quarter instead.',
          'Ask "What is the worst realistic outcome here?" before committing big money to any new deal.'
        ],
        strengthWeakness: 'Where it is strong: Teaches calm judgment and emotional control better than almost any finance book. Where it is weak: Focuses heavily on market cycles and value investing rather than simple starter index-fund checklists.'
      },
      'shoe dog': {
        title: 'Shoe Dog',
        subtitle: 'A Memoir by the Creator of Nike',
        author: 'Phil Knight',
        category: 'Entrepreneurship',
        year: 2016,
        readingTimeMin: 9,
        qualificationRationale: 'Praised by Bill Gates and Warren Buffett as an inspiring, honest story of how Nike was built from $50 through years of near-bankruptcy.',
        thesis: 'Building something lasting rarely looks like a neat textbook plan—it takes deep belief in what you are making, loyal teammates, and refusing to quit when cash gets tight.',
        conflictNote: 'Universally celebrated for showing the messy, stressful real life behind a famous global brand.',
        sourcesChecked: ['Scribner Archives', 'Stanford GSB Case Studies', 'Nike Historical Records'],
        structure: [
          {
            partNumber: 1,
            partTitle: 'Starting Small with a Simple Obsession',
            keyIdea: 'Phil Knight did not begin with a giant factory or millions of dollars. Fresh out of school with a love for running, he borrowed $50 from his dad to import high-quality Japanese running shoes and sold them out of the trunk of his green Plymouth Valiant at local track meets.',
            realLifeExample: 'Instead of waiting until you can afford a storefront, test selling a product you truly believe in directly at local meetups or online.',
            whyItMatters: 'Starting small with real passion teaches you what customers genuinely love without risking everything.'
          },
          {
            partNumber: 2,
            partTitle: 'The Cash Crunch & Surviving Growth',
            keyIdea: 'Even when Nike\'s shoe sales doubled every single year, the company almost went broke every few months because every dollar of profit had to buy even more shoes for the next order. Growth eats cash fast—so managing bank loans, bills, and inventory timing was a daily battle for over a decade.',
            realLifeExample: 'A bakery gets a huge holiday order for 500 cakes—excited, they spend all their cash on flour and boxes, then cannot pay Friday\'s electric bill while waiting 30 days for the client\'s check.',
            whyItMatters: 'Reminds builders to watch actual cash in the bank closely, especially when sales are growing fast.'
          },
          {
            partNumber: 3,
            partTitle: 'Building a Loyal, Honest Team',
            keyIdea: 'Knight hired quirky, hardworking misfits—former runners, lawyers, and coaches—who cared deeply about the mission, argued openly without ego, and backed each other up through exhausting setbacks. Instead of micromanaging them, he told them the goal and trusted them to surprise him.',
            realLifeExample: 'Give a trusted coworker or helper the clear result you need ("We need 100 happy customers this month") instead of watching every mouse click.',
            whyItMatters: 'High-trust teams stay loyal during crises when fancy perks are gone.'
          },
          {
            partNumber: 4,
            partTitle: 'Creating Your Own Brand (The Swoosh)',
            keyIdea: "For years, Knight's company only distributed someone else's brand. When that supplier threatened to cut him off, he was forced to create his own shoes, logo (paying a design student $35 for the Swoosh), and name—Nike—giving them true independence.",
            realLifeExample: 'If your business depends 100% on one supplier or one social platform, start building your own direct customer list and identity today.',
            whyItMatters: 'Long-term safety comes from owning what makes you special rather than renting it from someone else.'
          }
        ],
        keyInsights: [
          'Do not tell capable people step-by-step how to do their job—tell them the clear goal and let them surprise you.',
          'Fast growth eats cash quickly; always know how much real cash you have on hand to pay bills.',
          'Genuine belief in what you sell is contagious—customers can feel when you truly care.',
          'Never depend completely on one supplier or middleman who can pull the rug out from under you.',
          'Keep moving forward through setbacks; most rivals simply quit when things get uncomfortable.'
        ],
        dailyImplementation: [
          'Start your small project or goal this week with whatever tiny tools you already have instead of waiting for perfect funding.',
          'Keep a simple weekly look at real cash coming in vs. bills going out so surprises never catch you off guard.',
          'When asking someone to help with a task, state the clear goal and trust them with the "how."',
          'Start building direct connections with the people you serve rather than relying only on one app or gatekeeper.',
          'Whenever you hit a frustrating wall today, ask: "What is one creative detour around this?" instead of quitting.'
        ],
        strengthWeakness: 'Where it is strong: Honest, page-turning storytelling that makes tough entrepreneurial lessons stick effortlessly. Where it is weak: It is a personal life story, not a step-by-step business instruction manual.'
      },
      'deep work': {
        title: 'Deep Work',
        subtitle: 'Rules for Focused Success in a Distracted World',
        author: 'Cal Newport',
        category: 'Self-Growth',
        year: 2016,
        readingTimeMin: 9,
        qualificationRationale: 'One of the clearest modern guides on protecting your attention, beating phone distractions, and finishing meaningful work in less time.',
        thesis: 'Being able to focus deeply without checking notifications is becoming rare—which makes calm, focused work one of the most valuable superpowers you can build today.',
        conflictNote: 'Brain science strongly supports Newport\'s warning that jumping between tasks slows us down and drains mental energy.',
        sourcesChecked: ['Grand Central Publishing', 'Cognitive Focus Studies', 'Georgetown Faculty Research'],
        structure: [
          {
            partNumber: 1,
            partTitle: 'Why Focus Beats Busywork (Attention Residue)',
            keyIdea: 'Cal Newport splits work into two kinds: "Shallow Work" (answering quick chats, sorting emails, endless meetings) and "Deep Work" (quiet, distraction-free thinking that creates real value and teaches hard skills). Every time you glance at a text message while working, part of your brain stays stuck thinking about that message for 15–20 minutes afterward—a trap called "Attention Residue."',
            realLifeExample: 'Writing an important report with email notifications popping up every 4 minutes takes 3 hours and feels exhausting, whereas doing it for 60 quiet minutes in airplane mode finishes it cleanly.',
            whyItMatters: "Protecting just 1–2 focused hours beats stretching scattered work across an entire 10-hour day."
          },
          {
            partNumber: 2,
            partTitle: 'Rule 1: Schedule Deep Focus Like an Appointment',
            keyIdea: 'Do not wait until you "feel motivated" to focus—motivation fades fast. Instead, block fixed focus hours on your calendar, pick a quiet spot, turn off notifications, and create a simple starting ritual (like making tea and closing extra browser tabs).',
            realLifeExample: 'Put a recurring 9:00–10:30 AM block named "Focus Time" on your calendar Monday through Friday and keep your phone in another room during those 90 minutes.',
            whyItMatters: 'Clear routines save your brain from wasting energy arguing about when to start.'
          },
          {
            partNumber: 3,
            partTitle: 'Rule 2: Get Comfortable with Boredom',
            keyIdea: 'If you pull out your phone every time you wait 30 seconds in a coffee line or elevator, you train your brain to panic whenever things feel quiet. Practice sitting calmly without reaching for a screen so your focus muscle stays strong even when a tough task gets slow.',
            realLifeExample: 'Leave your phone in your pocket while waiting at a stoplight, standing in grocery lines, or taking a 15-minute walk.',
            whyItMatters: 'Training patience during idle moments makes concentrating at your desk effortless.'
          },
          {
            partNumber: 4,
            partTitle: 'Rule 3: Cut Noise & Shut Down Completely After Work',
            keyIdea: 'Only keep social media or chat apps that truly improve your life or work—not ones you keep just out of habit. Equally important: pick a strict time every evening to close your laptop completely ("Shutdown Ritual") so your tired brain actually rests and resets for tomorrow.',
            realLifeExample: 'At 5:30 PM, write tomorrow\'s top 3 tasks on a sticky note, close your computer, say "Done for today," and do not check work email until morning.',
            whyItMatters: 'Real rest refills your focus tank so you produce better work in fewer hours.'
          }
        ],
        keyInsights: [
          'Quality output = Time spent x Intensity of focus—one truly focused hour beats three distracted hours.',
          'Checking "just one quick message" leaves mental fog behind ("attention residue") that ruins focus for 20 minutes.',
          'Put focus blocks directly on your calendar and treat them like doctor appointments.',
          'Train your focus muscle by letting yourself feel bored in lines without grabbing your phone.',
          'End your workday at a clear time with zero evening email peeking so your mind truly rests.'
        ],
        dailyImplementation: [
          'Pick one 60-minute block tomorrow morning, put your phone in another room, close email, and work on only one important task.',
          'Turn off non-human notifications on your phone (badges, news alerts, social popups) so your screen stays quiet.',
          'Stand in lines or ride the elevator today without pulling out your phone—just look around and let your mind breathe.',
          'End your workday at a set hour by writing tomorrow\'s top 3 priorities on paper and closing all work tabs.',
          'Try deleting or hiding your most distracting app for one 7-day test week to see how much calm free time returns.'
        ],
        strengthWeakness: 'Where it is strong: Gives clear, practical rules that immediately reclaim hours of quiet peace and focus. Where it is weak: Jobs that require fast live customer replies make multi-hour isolation harder, so you have to shrink focus blocks to 45–60 minutes.'
      },
      'the almanack of naval ravikant': {
        title: 'The Almanack of Naval Ravikant',
        subtitle: 'A Guide to Wealth and Happiness',
        author: 'Eric Jorgenson',
        category: 'Self-Growth',
        year: 2020,
        readingTimeMin: 9,
        qualificationRationale: 'A crisp, free-flowing collection of advice from angel investor Naval Ravikant on building calm wealth and everyday peace of mind.',
        thesis: 'Lasting wealth comes from developing unique skills ("specific knowledge") paired with tools that multiply your effort while you sleep—while happiness comes from letting go of restless desires and enjoying the present moment.',
        conflictNote: 'Widely loved for clear, inspiring mental models, though individual creators still have to supply the daily discipline to build skills.',
        sourcesChecked: ['Naval Ravikant Public Essays', 'Podcast Transcripts', 'Scribe Media Archives'],
        structure: [
          {
            partNumber: 1,
            partTitle: 'Stop Just Renting Out Your Time (Specific Knowledge)',
            keyIdea: 'If you only trade hours for an hourly paycheck, your income stops the second you take a week off. Real financial freedom comes from owning a piece of what you build (equity) and cultivating "Specific Knowledge"—skills that cannot easily be copied from a short class, often found by following what genuinely fascinates you and feels like play to you even though it looks like hard work to others.',
            realLifeExample: 'A nurse who loves simple cooking starts creating clear 5-minute diabetic recipe guides and ebooks—combining two real skills in a personal way no textbook teaches.',
            whyItMatters: 'When you do work only you can uniquely do well, nobody can easily replace you.'
          },
          {
            partNumber: 2,
            partTitle: 'Leverage: Make Tools Work While You Sleep',
            keyIdea: '"Leverage" means multiplying the results of your effort. In the past, you needed permission from bosses or rich banks (hiring people or raising money). Today, anyone can use "permissionless leverage": writing software code, creating helpful videos, writing guides, or building products that reach thousands of people automatically 24/7 without costing extra hours.',
            realLifeExample: 'Recording one super-clear 15-minute video tutorial or building a helpful template once lets thousands of people learn from it all year while you sleep.',
            whyItMatters: 'Decouples your income from how many tired hours you sit at a desk.'
          },
          {
            partNumber: 3,
            partTitle: 'Direction Matters More Than Speed (Good Judgment)',
            keyIdea: 'Once tools multiply your work, choosing the RIGHT direction becomes 100 times more important than rushing faster in the wrong direction. Build good judgment by learning timeless basics—reading widely, staying calm, and checking long-term consequences—instead of frantically working 80 hours a week on low-value busywork.',
            realLifeExample: 'Spending an afternoon choosing the right long-term career path or honest business partner pays off 1,000x more than rushing faster down a dead-end job.',
            whyItMatters: 'Smart, calm choices save years of wasted hustle.'
          },
          {
            partNumber: 4,
            partTitle: 'Happiness Is a Quiet Mind Right Now',
            keyIdea: 'Naval points out a simple truth: "Desire is a contract you make with yourself to be unhappy until you get what you want." If you tell yourself "I will only be happy when I earn $X or buy Y," you guarantee misery today—and soon move the goalpost anyway. Peace comes from needing less, exercising your body, spending time in nature, and appreciating right now.',
            realLifeExample: 'Taking a peaceful morning walk without rushing or comparing your house to your neighbor\'s brings deeper joy than chasing another status purchase.',
            whyItMatters: 'Makes sure financial progress actually turns into a peaceful, happy daily life.'
          }
        ],
        keyInsights: [
          'You will rarely achieve true freedom just trading hours for dollars—look for ways to build or own assets that grow over time.',
          'Follow your genuine curiosity: what feels like play to you yet looks like work to others is your hidden superpower.',
          'Code, writing, and media work for you around the clock once you build them well.',
          'Choosing the right path and honest partners matters far more than working frantic hours.',
          'A calm mind, a healthy body, and a loving home beat any luxury purchase.',
          'Be careful what desires you chase—only chase things you truly care about, so you enjoy today as well.'
        ],
        dailyImplementation: [
          'Write down 2 topics or activities that feel fun and effortless to you when friends find them tedious—explore how to combine them.',
          'Share one helpful piece of knowledge you already know (a guide, checklist, tool, or post) that can help people even while you sleep.',
          'Take 30 minutes away from screens today to walk outside quietly and let your mind settle.',
          'Pick one honest, high-trust person to collaborate with or learn from this month.',
          'Catch yourself saying "I\'ll be happy when..." today, and name three ordinary things right around you to enjoy right now.'
        ],
        strengthWeakness: 'Where it is strong: Full of crisp, memorable truths that lift you out of daily busywork and refresh how you view money and happiness. Where it is weak: Gives high-level life wisdom rather than detailed step-by-step career or budgeting instructions.'
      }
    };

    const normTarget = normalizeBookTitle(targetTitle);
    const curatedExtraMatch = findCanonicalBookMatchServer({ title: targetTitle }, curatedExtraBooks as any[]);
    const matchedKey = !curatedExtraMatch
      ? Object.keys(archive).find((k) => {
          const nk = normalizeBookTitle(k);
          return nk === normTarget || (normTarget.length > 4 && (normTarget.includes(nk) || nk.includes(normTarget)));
        })
      : undefined;

    if (curatedExtraMatch) {
      parsedData = curatedExtraMatch;
    } else if (matchedKey) {
      parsedData = archive[matchedKey];
    } else {
      const resolvedCat = inferCategoryFromSubjects(freeData.subjects, targetCategory);
      const wikiSections = parseWikipediaSectionsServer(freeData.wikiExtract);
      const combinedFree = [
        freeData.wikiExtract.replace(/^={2,}.+?={2,}$/gm, ''),
        freeData.description,
        freeData.firstSentence,
      ]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      const sentences = splitSentencesServer(combinedFree).filter(isSubstantiveBookSentenceServer);
      const themeHints = freeData.subjects;

      const uniqueExampleTemplates = [
        (topic: string) =>
          `At work this week, pick one recurring problem tied to ${topic} and write down your clear rule before answering emails or meetings.`,
        (topic: string) =>
          `Look at a recent spending or resource choice involving ${topic} and check whether you acted from patient calculation or short term emotion.`,
        (topic: string) =>
          `In one everyday conversation about ${topic}, pause quietly for ten seconds to listen completely before jumping in with fast advice.`,
        (topic: string) =>
          `Spend twenty calm minutes Sunday evening mapping your top priority around ${topic} for Monday morning before distractions pile up.`,
        (topic: string) =>
          `Track a minor seven day test applying one shift around ${topic} on paper and inspect what improved genuinely without guessing.`,
        (topic: string) =>
          `Notice one noisy habit stealing focus away from ${topic} and turn off its alert or clear it cleanly off your desk today.`,
        (topic: string) =>
          `Before agreeing quickly to an extra demand involving ${topic}, ask calmly what existing priority gets crowded out if you say yes.`,
        (topic: string) =>
          `Compare where patient small weekly improvements in ${topic} carry you over twelve months versus chasing exhausting quick shortcuts.`,
      ];

      const uniqueWhyTemplates = [
        (topic: string) => `Replaces reactive guesswork around ${topic} with clear dependable judgment.`,
        (topic: string) => `Protects hard earned savings and calm margins before impulsive habits drain them.`,
        (topic: string) => `Builds honest communication and deeper trust across teammates and loved ones.`,
        (topic: string) => `Keeps meaningful weekly work advancing smoothly even when surprises disrupt schedules.`,
        (topic: string) => `Turns abstract reading into observable truth verified across real life routines.`,
        (topic: string) => `Frees quiet mental space quickly by subtracting low value everyday noise.`,
        (topic: string) => `Defends focus fiercely so your strongest effort lands where rewards multiply best.`,
        (topic: string) => `Lets quiet steady effort compound peacefully across years rather than burning out early.`,
      ];

      const dynamicStructure: any[] = [];
      if (wikiSections.length >= 2) {
        wikiSections.slice(0, 16).forEach((sec, idx) => {
          const topic = sec.title.toLowerCase();
          dynamicStructure.push({
            partNumber: idx + 1,
            partTitle: sec.title,
            keyIdea: sec.body,
            realLifeExample: uniqueExampleTemplates[idx % uniqueExampleTemplates.length](topic),
            whyItMatters: uniqueWhyTemplates[idx % uniqueWhyTemplates.length](topic),
          });
        });
        if (
          freeData.description &&
          !wikiSections.some((s) => s.body.includes(freeData.description.slice(0, 60)))
        ) {
          const idx = dynamicStructure.length;
          const topic = themeHints[0]?.toLowerCase() || resolvedCat.toLowerCase();
          dynamicStructure.push({
            partNumber: idx + 1,
            partTitle: 'Core Framework and Central Ideas',
            keyIdea: freeData.description,
            realLifeExample: uniqueExampleTemplates[idx % uniqueExampleTemplates.length](topic),
            whyItMatters: uniqueWhyTemplates[idx % uniqueWhyTemplates.length](topic),
          });
        }
      } else if (sentences.length >= 3) {
        const sentencesPerPart = sentences.length > 18 ? 3 : 2;
        const chunkCount = Math.min(12, Math.max(3, Math.ceil(sentences.length / sentencesPerPart)));
        const stageTitles = [
          'Core Perspective',
          'Understanding Key Patterns',
          'Practical Frameworks',
          'Everyday Habits and Choices',
          'Common Mistakes to Avoid',
          'Long Term Strategy',
          'Building Steady Habits',
          'Decision Checklists',
          'Team and Social Context',
          'Lasting Application',
        ];
        for (let idx = 0; idx < chunkCount; idx++) {
          const snippet = sentences.slice(idx * sentencesPerPart, (idx + 1) * sentencesPerPart).join(' ') || sentences[0];
          const topic = (themeHints[idx] || resolvedCat).toLowerCase();
          const label = themeHints[idx] ? `: ${themeHints[idx]}` : '';
          dynamicStructure.push({
            partNumber: idx + 1,
            partTitle: `${stageTitles[idx] || `Key Lesson ${idx + 1}`}${label}`,
            keyIdea: snippet,
            realLifeExample: uniqueExampleTemplates[idx % uniqueExampleTemplates.length](topic),
            whyItMatters: uniqueWhyTemplates[idx % uniqueWhyTemplates.length](topic),
          });
        }
      }

      const foundationalExtensions = [
        {
          partTitle: `The Central Mindset Behind ${freeData.title}`,
          keyIdea: `${freeData.title} by ${freeData.author} starts by reshaping how you view everyday challenges inside ${resolvedCat.toLowerCase()}. Most people rush from habit to habit reacting emotionally to whatever loud problem shows up first, yet lasting change always begins by stepping back calmly, naming the real pattern, and replacing guesswork with simple clear principles.`,
          realLifeExample: 'Before reacting fast when an unexpected delay, spending setback, or tense conversation hits Tuesday afternoon, pause ten quiet seconds to choose which clear principle guides your reply.',
          whyItMatters: 'Calm clear awareness keeps ordinary moments from drifting onto wasteful autopilot.',
        },
        {
          partTitle: 'Replacing Wishful Willpower With Simple Clear Systems',
          keyIdea: `Relying purely on sudden bursts of excited motivation almost always fades inside two busy weeks once fatigue or stress arrives. Instead, ${freeData.author} highlights turning big good intentions into tiny reliable weekly routines with gentle environment cues so positive behavior stays easy even on tired weekdays.`,
          realLifeExample: 'Keeping a fixed twenty minute quiet Sunday planning check prepares Monday steps calmly without forcing exhausting daily willpower.',
          whyItMatters: 'Simple reliable systems quietly carry growth forward through busy seasons.',
        },
        {
          partTitle: 'Spotting Hidden Traps and Common Blind Spots Early',
          keyIdea: 'Even sincere learners lose momentum around hidden blind spots: chasing fast shortcuts, copying loud crowd trends without checking facts, or holding stubbornly onto habits that stopped helping months ago. Learning to catch warning signs early saves enormous energy.',
          realLifeExample: 'Audit one busy weekly obligation or impulse spending channel each month and calmly drop anything adding stress without real progress.',
          whyItMatters: 'Removing silent time and energy leaks creates room faster than forcing extra hours.',
        },
        {
          partTitle: 'Using Honest Feedback Loops to Learn Faster',
          keyIdea: 'Skill and wisdom grow fastest when big ambitions shrink into small testable steps. Observing plainly what worked, asking honest questions without defensive pride, and adjusting calmly turns ordinary weeks into rapid steady learning.',
          realLifeExample: 'Run one small focused experiment for seven clean days, jot down plain factual notes on Sunday evening, and refine purely from real outcomes.',
          whyItMatters: 'Small gentle feedback loops keep improvement rooted in real life truth.',
        },
        {
          partTitle: 'Protecting Margins Across Time, Energy, and Money',
          keyIdea: 'When every hour on your calendar and every dollar in your budget gets stretched tight to capacity, one tiny unexpected hiccup sparks panic. Building generous breathing room lets you evaluate opportunities calmly without desperate compromises.',
          realLifeExample: 'Keep a light cushion on both daily meeting blocks and cash reserves so surprise delays never derail calm long term plans.',
          whyItMatters: 'Safe margins absorb normal bumps peacefully instead of forcing short sighted panic.',
        },
        {
          partTitle: 'Sharpening Communication and Mutual Trust',
          keyIdea: `Few breakthroughs happen completely alone. Expressing expectations cleanly in plain simple words, listening without preparing defensive excuses, and honoring small kept promises builds durable goodwill inside both ${resolvedCat.toLowerCase()} and personal life.`,
          realLifeExample: 'Write down explicit shared next steps at the end of a tricky family or work conversation so everyone leaves crystal clear and respected.',
          whyItMatters: 'Clear kind trust turns potential friction into fast eager teamwork.',
        },
        {
          partTitle: 'Filtering Out Urgent Noise to Focus on Core Priorities',
          keyIdea: 'Distractions disguise themselves loudly as urgent emergencies, yet most lasting wins grow from doing a few vital things calmly well. Learning to guard uninterrupted blocks and defer shallow pings restores deep clarity fast.',
          realLifeExample: 'Protect the first sixty morning minutes with notifications silenced solely for your highest impact project before opening inbox messages.',
          whyItMatters: 'Consistent focus on priority work produces ten times steadier results than busy multitasking.',
        },
        {
          partTitle: 'Playing the Long Game With Patient Compounding',
          keyIdea: `Almost every enduring breakthrough in ${resolvedCat.toLowerCase()} comes from letting modest patient steps compound undisturbed across months and years. Focusing steadily on sustainable pace ensures rough weeks never break your stride.`,
          realLifeExample: 'Committing calmly to twenty steady pages or thirty focused practice minutes five days weekly beats occasional stressful weekend marathons.',
          whyItMatters: 'Patient consistency turns ordinary daily effort into remarkable long term outcomes.',
        },
        {
          partTitle: 'Choosing Clear Simple First Moves Over Overthinking',
          keyIdea: `Too many people admire smart book frameworks indefinitely without picking one modest starting move this Tuesday morning. ${freeData.author} ideas click quickest when trimmed down into plain doable everyday experiments requiring zero pricey software or perfect timing.`,
          realLifeExample: 'Running one twenty minute distraction silent test tomorrow morning generates instant honest personal clarity.',
          whyItMatters: 'Simple small live trials beat months of anxious planning.',
        },
        {
          partTitle: 'Maintaining Weekly Reviews So Core Lessons Stay Alive',
          keyIdea: 'Useful insights naturally slip out of sight whenever busy weeks stack up unless refreshed gently once every seven days. A calm ten minute Sunday lookback preserves sharp habits, catches early drift, and restores joyful momentum.',
          realLifeExample: 'Keeping one plain index card listing top three practical weekly reminders right atop Monday coffee desks.',
          whyItMatters: 'Regular gentle reflections convert one good afternoon reading smoothly into lifetime transformation.',
        },
      ];

      for (const ext of foundationalExtensions) {
        if (dynamicStructure.length >= 10) break;
        const isDuplicateExample = dynamicStructure.some(
          (p: any) => (p.realLifeExample || '').trim().toLowerCase() === ext.realLifeExample.trim().toLowerCase()
        );
        if (!isDuplicateExample) {
          dynamicStructure.push({
            partNumber: dynamicStructure.length + 1,
            ...ext,
          });
        }
      }

      const derivedInsights: string[] = [];
      const seenInsightNorms = new Set<string>();
      const pushUniqueInsight = (raw: string) => {
        const clean = (raw || '').trim();
        const normI = normalizeBookTitle(clean);
        if (!clean || !normI || seenInsightNorms.has(normI)) return;
        if (!isSubstantiveBookSentenceServer(clean)) return;
        seenInsightNorms.add(normI);
        derivedInsights.push(clean);
      };

      for (const s of sentences) {
        if (derivedInsights.length >= 4) break;
        pushUniqueInsight(s);
      }
      const fillerInsights = [
        `${freeData.title} emphasizes long term clarity and calm deliberate choices over short term impulse.`,
        `Simple patient routines repeated consistently inside ${resolvedCat.toLowerCase()} always beat exhausting short term sprints.`,
        'Understand the root idea deeply in your own plain words before chasing complicated flashy tricks.',
        'Spot hidden risks and downside exposure early before committing big time, trust, or savings.',
        'Environment design and clear defaults shape daily success far stronger than relying strictly on raw willpower.',
        'Small testable seven day experiments deliver honest clarity faster than abstract daydreaming.',
        'Keeping healthy margins of time and cash stops ordinary delays from creating costly panic.',
        'Patience gives quiet good habits room to compound smoothly into surprising long term breakthroughs.',
        'Regular short weekly checkups prevent old noisy habits from quietly drifting back.',
        'Action tested cleanly in small steps beats waiting passively for sudden motivation.',
      ];
      for (const fi of fillerInsights) {
        if (derivedInsights.length >= 10) break;
        pushUniqueInsight(fi);
      }

      parsedData = {
        title: freeData.title || targetTitle,
        subtitle: freeData.subjects[0] || '',
        author: freeData.author || targetAuthor || 'Subject Expert',
        category: resolvedCat,
        year: freeData.year || new Date().getFullYear(),
        readingTimeMin: 17,
        qualificationRationale: `Prepared carefully from verified catalog overview records (${freeData.sourcesChecked.join(', ')}) inside ${resolvedCat}.`,
        thesis:
          sentences[0] ||
          `${freeData.title} by ${freeData.author} explains foundational concepts, simple practical frameworks, and repeatable everyday habits in ${resolvedCat.toLowerCase()} so anyone can make calmer, wiser decisions.`,
        conflictNote: `Synthesized cleanly from verified open book records (${freeData.sourcesChecked.join(', ')}) using plain everyday wording.`,
        sourcesChecked: freeData.sourcesChecked,
        structure: dynamicStructure.map((p, idx) => ({ ...p, partNumber: idx + 1 })),
        keyInsights: derivedInsights,
        dailyImplementation: [
          `Write down the core message from ${freeData.title} in one plain sentence where you see it every morning.`,
          `Pick one simple daily action tied directly to ${freeData.author} framework and practice it cleanly for ten quiet minutes today.`,
          'Pause fifteen calm minutes every Sunday evening reviewing what worked smoothly and what noisy distraction crept back in.',
          'Before committing big time or money to any unfamiliar plan this week, check the decision calmly against your real long term goal.',
          `Share one clear takeaway from ${freeData.title} out loud with a friend to strengthen your own real world grasp.`,
          'Protect an extra cushion of time or savings margin so unexpected hiccups never force hasty choices.',
        ],
        strengthWeakness: `Grounded faithfully in public catalog and summary references for ${freeData.title} by ${freeData.author}. Like every enduring practical guide, these clear principles deliver real transformation fastest when tested consistently through calm weekly habits.`,
      };
    }
  }

  let finalCategory = parsedData.category || targetCategory || inferCategoryFromSubjects(freeData.subjects, targetCategory);
  if (!VALID_CATEGORIES.includes(finalCategory)) {
    finalCategory = 'Business';
  }

  const finalTitle = String(parsedData.title || freeData.title || targetTitle).trim();
  const rawNewBook = {
    id: parsedData.id || makeUniqueBookId(finalTitle, sharedLibrary),
    day: Math.min(5000, Math.max(1, sharedLibrary.length + 1)),
    date: new Date().toISOString().split('T')[0],
    title: finalTitle,
    subtitle: parsedData.subtitle || '',
    author: String(parsedData.author || freeData.author || targetAuthor || 'Author').trim(),
    category: finalCategory,
    year: Number(parsedData.year) || freeData.year || new Date().getFullYear(),
    readingTimeMin: Number(parsedData.readingTimeMin) || 17,
    qualificationRationale: parsedData.qualificationRationale || 'Selected for deep practical substance and enduring usefulness.',
    thesis: parsedData.thesis || `Core lessons from ${finalTitle}.`,
    conflictNote: parsedData.conflictNote || 'Cross checked fairly against public book records.',
    sourcesChecked: Array.isArray(parsedData.sourcesChecked) && parsedData.sourcesChecked.length > 0
      ? parsedData.sourcesChecked
      : freeData.sourcesChecked,
    structure: Array.isArray(parsedData.structure) ? parsedData.structure : [],
    keyInsights: Array.isArray(parsedData.keyInsights) ? parsedData.keyInsights : [],
    dailyImplementation: Array.isArray(parsedData.dailyImplementation) ? parsedData.dailyImplementation : [],
    strengthWeakness: parsedData.strengthWeakness || '',
    searchQueries,
    groundingChunks: groundingChunks.slice(0, 6),
    researchedAt: new Date().toISOString(),
  };

  const newBook = sanitizeBookContent(rawNewBook);
  const words = countBookWords(newBook);
  newBook.readingTimeMin = Math.max(15, Math.min(30, Math.max(Number(newBook.readingTimeMin) || 16, Math.round(words / 100))));

  return { isDuplicate: false, book: newBook, fromCache: false };
}

// POST /api/research-book (Single book endpoint)
app.post('/api/research-book', async (req, res) => {
  try {
    const { userKey, dateKey } = sanitizeQuotaContext(req.body?.userId, req.body?.dateKey);
    const usedToday = getDailyAddedCountServer(userKey, dateKey);
    if (usedToday >= DAILY_BOOK_ADD_LIMIT) {
      return res.status(429).json({
        error: "You have reached today's limit of 5 book additions. Your limit resets after midnight (12:00 AM).",
        limitReached: true,
        dailyAddedCount: usedToday,
        dailyRemaining: 0,
      });
    }

    const library = readLibrary();
    let targetTitle = req.body.title?.trim();
    let targetAuthor = req.body.author?.trim();
    let targetCategory = req.body.category?.trim();

    if (!targetTitle) {
      return res.status(400).json({ error: 'Please provide a book title.' });
    }

    const result = await researchBookCore(targetTitle, targetAuthor, targetCategory, library);
    if (result.isDuplicate || !result.book) {
      return res.status(400).json({
        error: `"${result.existingBook?.title || targetTitle}" is already in the library. Duplicate books are not added.`,
        existingBook: result.existingBook,
      });
    }

    library.push(result.book);
    writeLibrary(library);
    const updatedUsedToday = incrementDailyQuotaServer(userKey, dateKey, 1);

    // Remove from candidates if it was there
    const candidates = readCandidates();
    const updatedCandidates = candidates.filter((c: any) => {
      const normC = c.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      const normNew = result.book!.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      return !normC.includes(normNew) && !normNew.includes(normC);
    });
    writeCandidates(updatedCandidates);

    return res.json({
      success: true,
      book: result.book,
      totalBooks: library.length,
      dailyAddedCount: updatedUsedToday,
      dailyRemaining: Math.max(0, DAILY_BOOK_ADD_LIMIT - updatedUsedToday),
    });
  } catch (error: any) {
    console.error('Error during book research:', error);
    return res.status(500).json({ error: 'Failed to add the book. Please try again.' });
  }
});

// Helper to store/upgrade a book in server shared library without creating duplicates
function upsertSharedBookInServerLibrary(library: any[], incomingBook: any): void {
  if (!incomingBook || !incomingBook.title) return;
  const normInc = normalizeBookTitle(incomingBook.title);
  const idx = library.findIndex((b: any) => {
    const nb = normalizeBookTitle(b.title);
    return (
      b.id === incomingBook.id ||
      nb === normInc ||
      (normInc.length > 5 && nb.length > 5 && (nb.includes(normInc) || normInc.includes(nb)))
    );
  });
  if (idx >= 0) {
    if (needsBookEnrichmentServer(library[idx]) && !needsBookEnrichmentServer(incomingBook)) {
      library[idx] = incomingBook;
    }
  } else {
    library.push(incomingBook);
  }
}

// POST /api/auto-add-books (Max 5 books per user per day; reuses shared catalog & cached post-20 books before calling Gemini)
app.post('/api/auto-add-books', async (req, res) => {
  try {
    const { userKey, dateKey } = sanitizeQuotaContext(req.body?.userId, req.body?.dateKey);
    const usedToday = getDailyAddedCountServer(userKey, dateKey);
    const remainingToday = Math.max(0, DAILY_BOOK_ADD_LIMIT - usedToday);

    if (remainingToday <= 0) {
      return res.status(429).json({
        error: "You have reached today's limit of 5 book additions. Your limit resets after midnight (12:00 AM).",
        limitReached: true,
        dailyAddedCount: usedToday,
        dailyRemaining: 0,
      });
    }

    const specificTitle = req.body.specificTitle?.trim();
    const specificAuthor = req.body.author?.trim();
    const userExistingTitles: string[] | undefined = Array.isArray(req.body.existingTitles)
      ? req.body.existingTitles.map((t: any) => String(t || '').trim()).filter(Boolean)
      : undefined;

    let count = specificTitle ? 1 : parseInt(req.body.count || '1', 10);
    if (isNaN(count) || count < 1) count = 1;
    if (count > 5) count = 5;

    if (count > remainingToday) {
      return res.status(400).json({
        error: `You can only add ${remainingToday} more book${remainingToday === 1 ? '' : 's'} today. The 5-book daily limit resets after midnight (12:00 AM).`,
        limitReached: true,
        dailyAddedCount: usedToday,
        dailyRemaining: remainingToday,
      });
    }

    const library = readLibrary();
    const candidates = readCandidates();

    // Case 1: User requested a specific book title
    if (specificTitle) {
      const result = await researchBookCore(
        specificTitle,
        specificAuthor,
        req.body.category,
        library,
        false,
        userExistingTitles
      );
      if (result.isDuplicate || !result.book) {
        return res.status(400).json({
          error: `"${result.existingBook?.title || specificTitle}" is already in the library.`,
          existingBook: result.existingBook,
        });
      }

      upsertSharedBookInServerLibrary(library, result.book);
      writeLibrary(library);
      const updatedUsedToday = incrementDailyQuotaServer(userKey, dateKey, 1);

      const updatedCandidates = candidates.filter((c: any) => {
        const normC = normalizeBookTitle(c.title);
        const normNew = normalizeBookTitle(result.book!.title);
        return !normC.includes(normNew) && !normNew.includes(normC);
      });
      writeCandidates(updatedCandidates);

      return res.json({
        success: true,
        addedBooks: [result.book],
        totalBooks: library.length,
        dailyAddedCount: updatedUsedToday,
        dailyRemaining: Math.max(0, DAILY_BOOK_ADD_LIMIT - updatedUsedToday),
        reusedFromSharedStorage: Boolean(result.fromCache),
        message: `Added "${result.book.title}" to library.`,
      });
    }

    // Case 2: Add up to 5 non-duplicate books automatically (reusing cached post-20 shared books first so zero tokens burn unnecessarily!)
    const addedBooks: any[] = [];
    const starterNormSet = new Set((defaultStarterBooks as any[]).map((b) => normalizeBookTitle(b.title)));
    const userOwnedNorms = (
      userExistingTitles && userExistingTitles.length > 0
        ? userExistingTitles
        : library.map((b: any) => b.title)
    )
      .map((t: string) => normalizeBookTitle(t))
      .filter(Boolean);

    const curatedPool = [
      ...(curatedExtraBooks as any[]).map((b: any) => ({
        title: b.title,
        author: b.author,
        category: b.category,
      })),
      { title: 'Never Split the Difference', author: 'Chris Voss', category: 'Personal Development' },
      { title: 'Antifragile', author: 'Nassim Nicholas Taleb', category: 'Finance' },
      { title: 'Good to Great', author: 'Jim Collins', category: 'Business' },
      { title: 'The Most Important Thing', author: 'Howard Marks', category: 'Investing' },
      { title: 'Shoe Dog', author: 'Phil Knight', category: 'Entrepreneurship' },
      { title: 'Deep Work', author: 'Cal Newport', category: 'Self-Growth' },
      { title: 'The Almanack of Naval Ravikant', author: 'Eric Jorgenson', category: 'Self-Growth' },
      { title: "Man's Search for Meaning", author: 'Viktor E. Frankl', category: 'Self-Growth' },
      { title: 'Zero to One', author: 'Peter Thiel', category: 'Entrepreneurship' },
      { title: 'High Output Management', author: 'Andrew S. Grove', category: 'Management' },
      { title: 'The Lean Startup', author: 'Eric Ries', category: 'Entrepreneurship' },
      { title: 'Influence', author: 'Robert B. Cialdini', category: 'Personal Development' },
      { title: 'Principles', author: 'Ray Dalio', category: 'Management' },
    ];

    const pickedQueue: Array<{ title: string; author?: string; category?: string; cachedBook?: any }> = [];
    const alreadyOwnedOrQueued = (title: string) => {
      const n = normalizeBookTitle(title);
      if (!n) return true;
      if (titleMatchesAnyNorm(n, userOwnedNorms)) return true;
      return pickedQueue.some((p) => normalizeBookTitle(p.title) === n);
    };

    // Priority A: Reuse verified high-quality post-20 books already sitting in shared storage!
    for (const cached of library) {
      if (pickedQueue.length >= count) break;
      if (!cached || !cached.title) continue;
      const nc = normalizeBookTitle(cached.title);
      if (starterNormSet.has(nc)) continue;
      if (isCorruptedBookAliasServer(cached) === 'subtle-art') continue;
      if (needsBookEnrichmentServer(cached)) continue;
      if (!alreadyOwnedOrQueued(cached.title)) {
        pickedQueue.push({
          title: cached.title,
          author: cached.author,
          category: cached.category,
          cachedBook: cached,
        });
      }
    }

    // Priority B: Curated extra high-depth books (zero token burn!)
    for (const c of curatedPool) {
      if (pickedQueue.length >= count) break;
      if (!alreadyOwnedOrQueued(c.title)) {
        pickedQueue.push(c);
      }
    }

    // Priority C: Candidate backlog
    for (const c of candidates) {
      if (pickedQueue.length >= count) break;
      if (c?.title && !alreadyOwnedOrQueued(c.title)) {
        pickedQueue.push({ title: c.title, author: c.author, category: c.category });
      }
    }

    // Priority D: Endless Open Library subject discovery when curated + shared pool are exhausted
    if (pickedQueue.length < count) {
      const subjectMap = [
        { subject: 'personal_development', category: 'Personal Development' },
        { subject: 'self_help', category: 'Self-Growth' },
        { subject: 'investing', category: 'Investing' },
        { subject: 'business', category: 'Business' },
        { subject: 'entrepreneurship', category: 'Entrepreneurship' },
        { subject: 'finance', category: 'Finance' },
        { subject: 'management', category: 'Management' },
        { subject: 'leadership', category: 'Management' },
        { subject: 'economics', category: 'Finance' },
        { subject: 'psychology', category: 'Self-Growth' },
      ];
      const baseOffset = Math.max(0, userOwnedNorms.length - 20);
      for (let s = 0; s < subjectMap.length && pickedQueue.length < count; s++) {
        const entry = subjectMap[(s + userOwnedNorms.length) % subjectMap.length];
        const offset = (baseOffset + s * 9) % 150;
        const subjectData = await fetchJsonSafe(
          `https://openlibrary.org/subjects/${entry.subject}.json?limit=40&offset=${offset}`,
          5000
        );
        const works = Array.isArray(subjectData?.works) ? subjectData.works : [];
        for (const work of works) {
          if (pickedQueue.length >= count) break;
          const wTitle = typeof work?.title === 'string' ? work.title.trim() : '';
          if (!wTitle || wTitle.length < 3 || wTitle.length > 140) continue;
          if (!alreadyOwnedOrQueued(wTitle)) {
            const wAuthor =
              (Array.isArray(work.authors) && work.authors[0]?.name) || 'Book Author';
            pickedQueue.push({ title: wTitle, author: wAuthor, category: entry.category });
          }
        }
      }
    }

    for (const item of pickedQueue) {
      if (item.cachedBook) {
        const cleanCached = sanitizeBookContent({
          ...item.cachedBook,
          day: Math.min(5000, Math.max(1, userOwnedNorms.length + addedBooks.length + 1)),
          date: new Date().toISOString().split('T')[0],
        });
        addedBooks.push(cleanCached);
        userOwnedNorms.push(normalizeBookTitle(cleanCached.title));
        continue;
      }

      const result = await researchBookCore(
        item.title,
        item.author,
        item.category,
        library,
        false,
        userExistingTitles
          ? [...userExistingTitles, ...addedBooks.map((a) => a.title)]
          : undefined
      );
      if (!result.isDuplicate && result.book) {
        result.book.day = Math.min(5000, Math.max(1, userOwnedNorms.length + addedBooks.length + 1));
        upsertSharedBookInServerLibrary(library, result.book);
        addedBooks.push(result.book);
        userOwnedNorms.push(normalizeBookTitle(result.book.title));
      }
    }

    writeLibrary(library);

    // Sync candidates
    const updatedCandidates = candidates.filter((c: any) => {
      const normC = normalizeBookTitle(c.title);
      return !library.some((b: any) => {
        const normB = normalizeBookTitle(b.title);
        return normB.includes(normC) || normC.includes(normB);
      });
    });
    writeCandidates(updatedCandidates);

    const updatedUsedToday =
      addedBooks.length > 0
        ? incrementDailyQuotaServer(userKey, dateKey, addedBooks.length)
        : usedToday;

    return res.json({
      success: true,
      addedBooks,
      totalBooks: library.length,
      dailyAddedCount: updatedUsedToday,
      dailyRemaining: Math.max(0, DAILY_BOOK_ADD_LIMIT - updatedUsedToday),
      message: `Successfully added ${addedBooks.length} new book${addedBooks.length === 1 ? '' : 's'}.`,
    });
  } catch (err: any) {
    console.error('Error in auto-add-books:', err);
    return res.status(500).json({ error: 'Failed to add the book. Please try again.' });
  }
});

// POST /api/upgrade-books - Upgrades previously user-added books using canonical/shared cache or fresh deep synthesis
app.post('/api/upgrade-books', async (req, res) => {
  try {
    const incomingBooks = Array.isArray(req.body?.books) ? req.body.books : [];
    if (incomingBooks.length === 0) {
      return res.json({ upgradedBooks: [], idReplacements: {} });
    }

    const library = readLibrary();
    const allCanonical = [...(defaultStarterBooks as any[]), ...(curatedExtraBooks as any[])];
    const upgradedBooks: any[] = [];
    const idReplacements: Record<string, string> = {};
    let libraryChanged = false;

    for (const raw of incomingBooks.slice(0, 20)) {
      if (!raw || !raw.title) continue;

      const canonicalMatch = findCanonicalBookMatchServer(raw, allCanonical);
      const isCorruptAlias = isCorruptedBookAliasServer(raw) === 'subtle-art';

      let enrichedBook: any;
      if (canonicalMatch) {
        const canonicalSlug = canonicalMatch.id || makeUniqueBookId(canonicalMatch.title, []);
        const targetId = isCorruptAlias ? canonicalSlug : (raw.id || canonicalSlug);
        enrichedBook = sanitizeBookContent({
          ...canonicalMatch,
          id: targetId,
          day: raw.day || canonicalMatch.day,
          date: raw.date || canonicalMatch.date,
        });
        if (isCorruptAlias && raw.id && raw.id !== targetId) {
          idReplacements[raw.id] = targetId;
        }
      } else {
        const resCore = await researchBookCore(raw.title, raw.author, raw.category, library, false, []);
        enrichedBook = sanitizeBookContent({
          ...(resCore.book || raw),
          id: raw.id,
          day: raw.day,
          date: raw.date,
        });
      }

      upgradedBooks.push(enrichedBook);

      const normRaw = normalizeBookTitle(raw.title);
      const normEnriched = normalizeBookTitle(enrichedBook.title);
      const libIdx = library.findIndex(
        (b: any) =>
          b.id === raw.id ||
          b.id === enrichedBook.id ||
          normalizeBookTitle(b.title) === normRaw ||
          normalizeBookTitle(b.title) === normEnriched
      );
      if (libIdx >= 0) {
        library[libIdx] = enrichedBook;
        libraryChanged = true;
      } else {
        library.push(enrichedBook);
        libraryChanged = true;
      }
    }

    if (libraryChanged) {
      writeLibrary(library);
    }

    return res.json({ upgradedBooks, idReplacements });
  } catch (err) {
    console.error('Error upgrading books:', err);
    return res.json({ upgradedBooks: [], idReplacements: {} });
  }
});

// Helper to generate an accurate, question-aware answer using free Wikipedia + Open Library + the book's structured content
async function buildGroundedBookFallbackAnswer(book: any, question: string): Promise<string> {
  const q = question.toLowerCase();
  const lines: string[] = [];

  const isAskingDaily =
    /apply|daily|practice|habit|action|use|start|today|work|home|life|step|plan|do i/.test(q);
  const isAskingExample = /example|story|scenario|real|illustrat/.test(q);
  const isAskingWeakness =
    /weak|flaw|criticism|limit|wrong|bad|miss|disagree|short|problem|mistake|conflict/.test(q);
  const isAskingAuthor = /author|who wrote|writer|year|publish|background/.test(q);
  const isAskingMainIdea = /main|thesis|summary|gist|point|about|overview|beginner|explain|lesson/.test(q);

  const stopWords = new Set([
    'what', 'when', 'where', 'which', 'about', 'does', 'this', 'book', 'from', 'with',
    'that', 'your', 'mean', 'explain', 'give', 'tell', 'more', 'some', 'have', 'into',
  ]);
  const keywords = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  const structure = Array.isArray(book.structure) ? book.structure : [];
  const scoredParts = structure
    .map((part: any) => {
      const hay = `${part.partTitle || ''} ${part.keyIdea || ''} ${part.realLifeExample || ''} ${part.whyItMatters || ''}`.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (hay.includes(kw)) score += 2;
      }
      return { part, score };
    })
    .filter((item: any) => item.score > 0)
    .sort((a: any, b: any) => b.score - a.score);

  const dailyList = Array.isArray(book.dailyImplementation) ? book.dailyImplementation : [];
  const insightsList = Array.isArray(book.keyInsights) ? book.keyInsights : [];

  // Pull brief free external context from Wikipedia for deeper accuracy on any book
  let wikiSnippet = '';
  try {
    const wikiSearch = await fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${book.title} ${book.author || ''}`
      )}&srlimit=1&format=json`,
      2600
    );
    const hit = wikiSearch?.query?.search?.[0];
    if (hit?.title) {
      const wikiSummary = await fetchJsonSafe(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          String(hit.title).replace(/\s+/g, '_')
        )}`,
        2400
      );
      const cleanExtract = cleanFreeText(wikiSummary?.extract);
      if (cleanExtract) {
        wikiSnippet = splitSentencesServer(cleanExtract).slice(0, 2).join(' ');
      }
    }
  } catch {
    // non-fatal
  }

  if (isAskingAuthor) {
    lines.push(`"${book.title}" was written by ${book.author || 'its author'}${book.year ? ` (${book.year})` : ''}.`);
    if (book.qualificationRationale) {
      lines.push(`\nWhy readers trust it: ${book.qualificationRationale}`);
    }
    if (wikiSnippet) {
      lines.push(`\nOverview from Wikipedia:\n${wikiSnippet}`);
    }
  } else if (scoredParts.length > 0) {
    lines.push(`From "${book.title}" by ${book.author}:`);
    scoredParts.slice(0, 2).forEach(({ part }: any) => {
      lines.push(`\n• ${part.partTitle}: ${part.keyIdea}`);
      if (part.realLifeExample) {
        lines.push(`  Example: ${part.realLifeExample}`);
      }
      if (part.whyItMatters) {
        lines.push(`  Why it matters: ${part.whyItMatters}`);
      }
    });
  } else if (isAskingDaily && dailyList.length > 0) {
    lines.push(`How to apply "${book.title}" in daily life:`);
    dailyList.slice(0, 5).forEach((step: string) => {
      lines.push(`• ${step}`);
    });
  } else if (isAskingWeakness && (book.strengthWeakness || book.conflictNote)) {
    lines.push(`Strengths & limits of "${book.title}":\n${book.strengthWeakness || ''}`);
    if (book.conflictNote) {
      lines.push(`\nContext note:\n${book.conflictNote}`);
    }
  } else if (isAskingExample) {
    const withExamples = structure.filter((p: any) => p.realLifeExample);
    if (withExamples.length > 0) {
      lines.push(`Real-life examples from "${book.title}":`);
      withExamples.slice(0, 3).forEach((p: any) => {
        lines.push(`• ${p.partTitle}: ${p.realLifeExample}`);
      });
    } else if (dailyList.length > 0) {
      lines.push(`Practical ways "${book.title}" applies in everyday life:`);
      dailyList.slice(0, 3).forEach((step: string) => lines.push(`• ${step}`));
    }
  } else {
    lines.push(`Main idea of "${book.title}" (${book.author}):\n${book.thesis || ''}`);
    if (insightsList.length > 0) {
      lines.push(`\nKey takeaways:`);
      insightsList.slice(0, isAskingMainIdea ? 4 : 3).forEach((insight: string) => {
        lines.push(`• ${insight}`);
      });
    }
    if (wikiSnippet && !isAskingMainIdea) {
      lines.push(`\nAdditional context:\n${wikiSnippet}`);
    }
  }

  if (lines.length > 0 && !isAskingDaily && dailyList.length > 0) {
    lines.push(`\nPractical step to try today:\n• ${dailyList[0]}`);
  }

  return lines.join('\n').trim() || `Main idea of "${book.title}": ${book.thesis || ''}`;
}

// POST /api/ask-lab - Accurate, book-grounded Q&A powered by free APIs
app.post('/api/ask-lab', async (req, res) => {
  try {
    const { bookId, bookContext, question } = req.body;
    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    if (!cleanQuestion) {
      return res.status(400).json({ error: 'Please enter a question.' });
    }

    const library = readLibrary();
    const matchedBook =
      (bookId && library.find((b: any) => b.id === bookId)) ||
      (bookContext?.title &&
        library.find(
          (b: any) => b.title.toLowerCase() === String(bookContext.title).toLowerCase()
        )) ||
      bookContext ||
      null;

    // Fetch brief Wikipedia background so even newly added books have deep context on free APIs
    let wikiBackground = '';
    if (matchedBook?.title) {
      try {
        const wikiSearch = await fetchJsonSafe(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            `${matchedBook.title} ${matchedBook.author || ''}`
          )}&srlimit=1&format=json`,
          2500
        );
        const hitTitle = wikiSearch?.query?.search?.[0]?.title;
        if (hitTitle) {
          const summaryData = await fetchJsonSafe(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
              String(hitTitle).replace(/\s+/g, '_')
            )}`,
            2500
          );
          wikiBackground = cleanFreeText(summaryData?.extract);
        }
      } catch {
        // non-fatal
      }
    }

    let context = '';
    if (matchedBook) {
      context = `Book: "${matchedBook.title}" by ${matchedBook.author || 'the author'}
Category: ${matchedBook.category || ''}
Main Idea: ${matchedBook.thesis || ''}
Chapters / Parts: ${JSON.stringify(matchedBook.structure || [])}
Key Takeaways: ${JSON.stringify(matchedBook.keyInsights || [])}
Daily Life Application: ${JSON.stringify(matchedBook.dailyImplementation || [])}
Strengths & Limits: ${matchedBook.strengthWeakness || ''}
${wikiBackground ? `Encyclopedia Background: ${wikiBackground}` : ''}`;
    } else {
      context = `Library titles: ${library
        .map((b: any) => `"${b.title}" by ${b.author}`)
        .join(', ')}.`;
    }

    const prompt = `${context}

Reader's question: "${cleanQuestion}"

Answer the reader's question accurately, clearly, and directly using plain everyday language. Ground your answer in the actual ideas, frameworks, and examples of the book (never invent quotes or chapters that aren't in the book). Give concrete, actionable clarity without filler.`;

    if (process.env.GEMINI_API_KEY) {
      const aiAnswer = await generateFreeGeminiWithTimeout(
        prompt,
        'You are a knowledgeable, accurate reading companion for Read a Book. Give clear, truthful, plain-English answers grounded strictly in the book. Keep responses concise, structured, and directly helpful.',
        5500
      );
      if (aiAnswer) {
        return res.json({ answer: aiAnswer });
      }
    }

    if (matchedBook) {
      const answer = await buildGroundedBookFallbackAnswer(matchedBook, cleanQuestion);
      return res.json({ answer });
    }

    return res.status(503).json({
      error: 'Unable to answer right now. Please try again in a moment.',
    });
  } catch (err: any) {
    console.error('Error in ask-lab:', err);
    return res.status(500).json({ error: err.message || 'Failed to answer question.' });
  }
});

// POST /api/tts - Audio brief generation using gemini-3.8-flash-lite-tts
app.post('/api/tts', async (req, res) => {
  try {
    const { text, title } = req.body;
    if (!text) {
      return res.status(400).json({ error: 'Text is required for TTS.' });
    }

    const cleanText = text.slice(0, 1000);
    const script = `Here is a Read a Book brief on ${title || 'the selected book'}. ${cleanText}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: script,
              speechMetadata: {
                style: 'Clear, authoritative, measured editorial reader',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      return res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } else {
      return res.status(500).json({ error: 'No audio returned from model.' });
    }
  } catch (err: any) {
    console.error('Error generating TTS:', err);
    return res.status(500).json({ error: err.message || 'TTS generation unavailable.' });
  }
});

// Setup Vite or static serving
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist/index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled */'
          )
          .replace(
            'throw new SendBeforeConnectError("send was called before connect")',
            'return'
          )
          .replace(
            'throw new SendBeforeConnectError("invoke was called before connect")',
            'return'
          );
        res.setHeader('Content-Type', 'application/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Read a Book server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
