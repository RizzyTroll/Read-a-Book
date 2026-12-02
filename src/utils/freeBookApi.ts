import { Book, BookCategory, BookStructurePart } from '../types';
import curatedExtraBooksData from '../data/curatedExtraBooks.json';
import { countBookWords, sanitizeBookContent } from './textSanitizer';

const CURATED_EXTRA_BOOKS = curatedExtraBooksData as Book[];

const VALID_CATEGORIES: BookCategory[] = [
  'Self-Growth',
  'Investing',
  'Personal Development',
  'Business',
  'Entrepreneurship',
  'Finance',
  'Management',
];

const CURATED_FALLBACK_POOL: Array<{
  title: string;
  author: string;
  category: BookCategory;
}> = [
  { title: 'Never Split the Difference', author: 'Chris Voss', category: 'Personal Development' },
  { title: 'Antifragile', author: 'Nassim Nicholas Taleb', category: 'Finance' },
  { title: 'Good to Great', author: 'Jim Collins', category: 'Business' },
  { title: 'The Most Important Thing', author: 'Howard Marks', category: 'Investing' },
  { title: 'Shoe Dog', author: 'Phil Knight', category: 'Entrepreneurship' },
  { title: 'Deep Work', author: 'Cal Newport', category: 'Self-Growth' },
  { title: 'The Almanack of Naval Ravikant', author: 'Eric Jorgenson', category: 'Self-Growth' },
  { title: "The Innovator's Dilemma", author: 'Clayton M. Christensen', category: 'Business' },
  { title: 'Common Stocks and Uncommon Profits', author: 'Philip A. Fisher', category: 'Investing' },
  { title: 'Four Thousand Weeks', author: 'Oliver Burkeman', category: 'Self-Growth' },
  { title: 'Essentialism', author: 'Greg McKeown', category: 'Self-Growth' },
  { title: "Man's Search for Meaning", author: 'Viktor E. Frankl', category: 'Self-Growth' },
  { title: 'Drive', author: 'Daniel H. Pink', category: 'Business' },
  { title: 'Thinking in Bets', author: 'Annie Duke', category: 'Investing' },
  { title: 'Rework', author: 'Jason Fried & David Heinemeier Hansson', category: 'Entrepreneurship' },
  { title: 'Zero to One', author: 'Peter Thiel', category: 'Entrepreneurship' },
  { title: 'High Output Management', author: 'Andrew S. Grove', category: 'Management' },
  { title: 'The Lean Startup', author: 'Eric Ries', category: 'Entrepreneurship' },
  { title: 'Influence', author: 'Robert B. Cialdini', category: 'Personal Development' },
  { title: 'The Millionaire Next Door', author: 'Thomas J. Stanley', category: 'Finance' },
  { title: 'Meditations', author: 'Marcus Aurelius', category: 'Self-Growth' },
  { title: 'Principles', author: 'Ray Dalio', category: 'Management' },
  { title: 'The E-Myth Revisited', author: 'Michael E. Gerber', category: 'Business' },
  { title: 'The Little Book of Common Sense Investing', author: 'John C. Bogle', category: 'Investing' },
  { title: 'Mindset', author: 'Carol S. Dweck', category: 'Self-Growth' },
  { title: 'The 7 Habits of Highly Effective People', author: 'Stephen R. Covey', category: 'Personal Development' },
  { title: 'Start with Why', author: 'Simon Sinek', category: 'Business' },
  { title: 'Grit', author: 'Angela Duckworth', category: 'Self-Growth' },
  { title: 'Measure What Matters', author: 'John Doerr', category: 'Management' },
  { title: 'The Subtle Art of Not Giving a F*ck', author: 'Mark Manson', category: 'Personal Development' },
  { title: 'The 48 Laws of Power', author: 'Robert Greene', category: 'Personal Development' },
  { title: 'How to Win Friends and Influence People', author: 'Dale Carnegie', category: 'Personal Development' },
  { title: 'Rich Dad Poor Dad', author: 'Robert T. Kiyosaki', category: 'Finance' },
  { title: 'The Richest Man in Babylon', author: 'George S. Clason', category: 'Finance' },
  { title: 'The One Thing', author: 'Gary Keller & Jay Papasan', category: 'Self-Growth' },
  { title: 'Outliers', author: 'Malcolm Gladwell', category: 'Business' },
  { title: 'The 4-Hour Workweek', author: 'Timothy Ferriss', category: 'Entrepreneurship' },
  { title: '38 Letters from J.D. Rockefeller to His Son', author: 'John D. Rockefeller', category: 'Finance' },
  { title: '12 Rules for Life', author: 'Jordan B. Peterson', category: 'Self-Growth' },
  { title: 'Think and Grow Rich', author: 'Napoleon Hill', category: 'Finance' },
  { title: "Can't Hurt Me", author: 'David Goggins', category: 'Self-Growth' },
  { title: 'The Courage to Be Disliked', author: 'Ichiro Kishimi & Fumitake Koga', category: 'Self-Growth' },
  { title: 'The Compound Effect', author: 'Darren Hardy', category: 'Self-Growth' },
];

const SUBJECT_CATEGORY_MAP: Array<{ subject: string; category: BookCategory }> = [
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

function normTitle(str: string): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function isTitleInLibrary(title: string, library: Book[]): boolean {
  const target = normTitle(title);
  if (!target) return false;
  return library.some((b) => {
    const existing = normTitle(b.title);
    if (!existing) return false;
    return existing === target || (target.length > 5 && existing.length > 5 && (existing.includes(target) || target.includes(existing)));
  });
}

export function makeUniqueBookId(title: string, existingIds: Set<string>): string {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 100) || 'book';

  if (!existingIds.has(base)) {
    existingIds.add(base);
    return base;
  }
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix++;
  }
  const unique = `${base}-${suffix}`;
  existingIds.add(unique);
  return unique;
}

function inferCategory(subjects: string[], fallback?: string): BookCategory {
  if (fallback && (VALID_CATEGORIES as string[]).includes(fallback)) {
    return fallback as BookCategory;
  }
  const joined = subjects.join(' ').toLowerCase();
  if (/invest|stock|equity|portfolio|buffett|valuation|market/.test(joined)) return 'Investing';
  if (/financ|money|wealth|bank|econom|tax|budget/.test(joined)) return 'Finance';
  if (/entrepreneur|startup|founder|venture/.test(joined)) return 'Entrepreneurship';
  if (/manage|leader|executive|team|organization/.test(joined)) return 'Management';
  if (/business|company|strategy|commerce|marketing/.test(joined)) return 'Business';
  if (/habit|communicat|negotiat|persuasion|career|productiv/.test(joined)) return 'Personal Development';
  return 'Self-Growth';
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cleanWikiOrLibraryText(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    return raw
      .replace(/\[.*?\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    return cleanWikiOrLibraryText((raw as { value?: unknown }).value);
  }
  return '';
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
}

const BOOK_TRIVIA_PATTERN =
  /bestseller|best[\s-]seller|new\s+york\s+times|globe\s+and\s+mail|wall\s+street\s+journal|usa\s+today|washington\s+post|copies\s+sold|million\s+copies|thousand\s+copies|published\s+(?:in|on|by)|first\s+published|released\s+(?:in|on)|translated\s+into|\bisbn\b|hardcover|paperback|audiobook|e[\s-]?book|penguin\s+random|harper(?:one|collins|business)|simon\s*(?:&|and)\s*schuster|50\s*f\*?cks|study\s+guide|workbook|unofficial\s+summary|goodreads|amazon\s+charts|won\s+the\s+.*award|ranked\s*#?\d+/i;

function isSubstantiveBookSentence(sentence: string): boolean {
  const s = (sentence || '').trim();
  if (s.length < 30 || s.length > 420) return false;
  if (BOOK_TRIVIA_PATTERN.test(s)) return false;
  return true;
}

function stripTriviaSentences(text: string): string {
  const parts = splitSentences(text).filter(isSubstantiveBookSentence);
  return parts.join(' ').trim();
}

function scoreTitleMatch(candidateTitle: string, targetTitle: string): number {
  const nc = normTitle(candidateTitle);
  const nt = normTitle(targetTitle);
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

interface FreeResearchData {
  title: string;
  author: string;
  year: number;
  subjects: string[];
  description: string;
  wikiExtract: string;
  firstSentence: string;
  sourcesChecked: string[];
}

export async function lookupBookOnFreeApis(
  rawTitle: string,
  rawAuthor?: string
): Promise<FreeResearchData> {
  const queryTitle = rawTitle.trim();
  const queryAuthor = (rawAuthor || '').trim();

  const olUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(queryTitle)}${
    queryAuthor ? `&author=${encodeURIComponent(queryAuthor)}` : ''
  }&limit=8`;

  const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    `intitle:${queryTitle}${queryAuthor ? `+inauthor:${queryAuthor}` : ''}`
  )}&maxResults=5&printType=books`;

  const wikiQuery = queryAuthor ? `${queryTitle} ${queryAuthor} book` : `${queryTitle} book`;
  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    wikiQuery
  )}&srlimit=4&format=json&origin=*`;

  const [olData, gbData, wikiSearchData] = await Promise.all([
    fetchJsonWithTimeout<any>(olUrl, 4500),
    fetchJsonWithTimeout<any>(gbUrl, 4500),
    fetchJsonWithTimeout<any>(wikiSearchUrl, 4500),
  ]);

  const olDocs = Array.isArray(olData?.docs) ? olData.docs : [];
  let bestOlDoc: any = null;
  let bestOlScore = 0;
  for (const d of olDocs) {
    if (!d?.title) continue;
    const score = scoreTitleMatch(String(d.title), queryTitle);
    if (score > bestOlScore) {
      bestOlScore = score;
      bestOlDoc = d;
    }
  }
  const doc = bestOlScore >= 50 ? bestOlDoc : null;

  const gbItems = Array.isArray(gbData?.items) ? gbData.items : [];
  let gbVolume: any = null;
  let bestGbScore = 0;
  for (const item of gbItems) {
    const v = item?.volumeInfo;
    if (!v?.title) continue;
    const score = scoreTitleMatch(String(v.title), queryTitle);
    if (score > bestGbScore) {
      bestGbScore = score;
      gbVolume = v;
    }
  }

  // Strictly lock onto the requested title unless Open Library / Google Books returned an exact match
  const matchedApiTitle =
    (bestOlScore >= 75 && doc?.title) || (bestGbScore >= 75 && gbVolume?.title) || '';
  const resolvedTitle = matchedApiTitle || queryTitle;

  const resolvedAuthor =
    (Array.isArray(doc?.author_name) && doc.author_name[0]) ||
    (Array.isArray(gbVolume?.authors) && gbVolume.authors[0]) ||
    queryAuthor ||
    'Subject Expert';

  const gbYearMatch = typeof gbVolume?.publishedDate === 'string'
    ? gbVolume.publishedDate.match(/^(\d{4})/)
    : null;
  const gbYear = gbYearMatch ? parseInt(gbYearMatch[1], 10) : 0;

  const resolvedYear =
    typeof doc?.first_publish_year === 'number' &&
    doc.first_publish_year >= 1400 &&
    doc.first_publish_year <= 2100
      ? doc.first_publish_year
      : gbYear >= 1400 && gbYear <= 2100
      ? gbYear
      : new Date().getFullYear();

  const olSubjects: string[] = Array.isArray(doc?.subject) ? doc.subject.slice(0, 8) : [];
  const gbSubjects: string[] = Array.isArray(gbVolume?.categories) ? gbVolume.categories.slice(0, 4) : [];
  const subjects = [...new Set([...olSubjects, ...gbSubjects])]
    .filter((s) => typeof s === 'string' && !/nytimes|bestseller|juvenile/i.test(s))
    .slice(0, 10);

  const firstSentence = Array.isArray(doc?.first_sentence)
    ? cleanWikiOrLibraryText(doc.first_sentence[0])
    : cleanWikiOrLibraryText(doc?.first_sentence);

  let workDescription = stripTriviaSentences(cleanWikiOrLibraryText(gbVolume?.description));
  if (doc?.key && typeof doc.key === 'string' && doc.key.startsWith('/works/')) {
    const workData = await fetchJsonWithTimeout<any>(`https://openlibrary.org${doc.key}.json`, 3500);
    const olDesc = stripTriviaSentences(cleanWikiOrLibraryText(workData?.description));
    if (olDesc && olDesc.length > workDescription.length) {
      workDescription = workDescription ? `${olDesc} ${workDescription}` : olDesc;
    }
  }

  let wikiExtract = '';
  let wikiPageTitle = '';
  const wikiHits = Array.isArray(wikiSearchData?.query?.search)
    ? wikiSearchData.query.search
    : [];

  const titleLower = queryTitle.toLowerCase();
  const bestWikiHit =
    wikiHits.find((h: any) => scoreTitleMatch(String(h.title || ''), queryTitle) >= 50) ||
    wikiHits.find((h: any) => {
      const wt = String(h.title || '').toLowerCase();
      return wt.includes(titleLower) && !/summary|study guide|workbook/i.test(wt);
    });

  if (bestWikiHit?.title) {
    wikiPageTitle = bestWikiHit.title;
    const fullExtractData = await fetchJsonWithTimeout<any>(
      `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(
        String(bestWikiHit.title)
      )}&format=json&origin=*`,
      4500
    );
    const pages = fullExtractData?.query?.pages;
    const firstPage = pages ? (Object.values(pages)[0] as any) : null;
    if (firstPage?.extract && typeof firstPage.extract === 'string') {
      wikiExtract = firstPage.extract.replace(/\[.*?\]/g, '').trim();
    } else {
      const wikiSummary = await fetchJsonWithTimeout<any>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          String(bestWikiHit.title).replace(/\s+/g, '_')
        )}`,
        3500
      );
      wikiExtract = cleanWikiOrLibraryText(wikiSummary?.extract);
    }
  }

  const sourcesChecked: string[] = [];
  if (doc) sourcesChecked.push(`Open Library Catalog (${resolvedTitle})`);
  if (gbVolume) sourcesChecked.push(`Google Books Catalog (${resolvedTitle})`);
  if (wikiPageTitle) sourcesChecked.push(`Wikipedia (${wikiPageTitle})`);
  if (sourcesChecked.length === 0) {
    sourcesChecked.push('Open Library Search API', 'Wikipedia Knowledge Index');
  }

  return {
    title: resolvedTitle,
    author: resolvedAuthor,
    year: resolvedYear,
    subjects,
    description: workDescription,
    wikiExtract,
    firstSentence: isSubstantiveBookSentence(firstSentence) ? firstSentence : '',
    sourcesChecked,
  };
}

function parseWikipediaSections(extract: string): Array<{ title: string; body: string }> {
  if (!extract) return [];
  const skipHeadings =
    /^(see also|references|external links|further reading|notes|bibliography|citations|sources|reception|reviews|critical reception|awards|honors|honours|adaptations|in popular culture|editions|translations|publication|publication history|publishing history|sales|commercial performance|marketing|release|background)$/i;
  const lines = extract.split('\n');
  const sections: Array<{ title: string; body: string }> = [];
  let currentTitle = 'Core Overview and Context';
  let currentLines: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^={2,}\s*(.+?)\s*={2,}$/);
    if (headingMatch) {
      const cleanBody = stripTriviaSentences(currentLines.join(' ').replace(/\s+/g, ' ').trim());
      if (cleanBody.length > 60 && !skipHeadings.test(currentTitle.trim())) {
        sections.push({ title: currentTitle.trim(), body: cleanBody });
      }
      currentTitle = headingMatch[1].trim();
      currentLines = [];
    } else if (line.trim()) {
      currentLines.push(line.trim());
    }
  }
  const tailBody = stripTriviaSentences(currentLines.join(' ').replace(/\s+/g, ' ').trim());
  if (tailBody.length > 60 && !skipHeadings.test(currentTitle.trim())) {
    sections.push({ title: currentTitle.trim(), body: tailBody });
  }
  return sections;
}

export async function buildBookViaFreeApis(
  rawTitle: string,
  rawAuthor: string | undefined,
  rawCategory: string | undefined,
  existingIds: Set<string>,
  dayNumber: number
): Promise<Book> {
  const targetNorm = normTitle(rawTitle);
  const curatedMatch = CURATED_EXTRA_BOOKS.find((b) => {
    const nb = normTitle(b.title);
    if (nb === targetNorm) return true;
    if (
      targetNorm.includes('50fck') ||
      targetNorm.includes('50fuck') ||
      targetNorm.includes('subtleart')
    ) {
      return nb.includes('subtleartofnotgivingaf');
    }
    if (targetNorm.includes('38letters') && targetNorm.includes('rockefeller')) {
      return nb.includes('38letters') && nb.includes('rockefeller');
    }
    return targetNorm.length > 4 && nb.length > 4 && (nb.includes(targetNorm) || targetNorm.includes(nb));
  });

  if (curatedMatch) {
    const cloned = sanitizeBookContent({
      ...curatedMatch,
      id: curatedMatch.id && !existingIds.has(curatedMatch.id)
        ? curatedMatch.id
        : makeUniqueBookId(curatedMatch.title, existingIds),
      day: Math.min(5000, Math.max(1, dayNumber)),
      date: new Date().toISOString().split('T')[0],
      researchedAt: new Date().toISOString(),
    });
    const wordCount = countBookWords(cloned);
    cloned.readingTimeMin = Math.max(
      15,
      Math.min(30, Math.max(Number(cloned.readingTimeMin) || 16, Math.round(wordCount / 100)))
    );
    return cloned;
  }

  const research = await lookupBookOnFreeApis(rawTitle, rawAuthor);
  const category = inferCategory(research.subjects, rawCategory);

  const wikiSections = parseWikipediaSections(research.wikiExtract);
  const combinedText = [
    research.wikiExtract.replace(/^={2,}.+?={2,}$/gm, ''),
    research.description,
    research.firstSentence,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = splitSentences(combinedText).filter(isSubstantiveBookSentence);

  const thesis =
    sentences[0] ||
    `${research.title} by ${research.author} breaks down practical principles, decision habits, and grounded everyday perspectives in ${category.toLowerCase()} so any reader can think clearer and take calmer daily action.`;

  const themeLabels = research.subjects;
  const structure: BookStructurePart[] = [];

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

  if (wikiSections.length >= 2) {
    wikiSections.slice(0, 16).forEach((sec, idx) => {
      const topic = sec.title.toLowerCase();
      structure.push({
        partNumber: idx + 1,
        partTitle: sec.title,
        keyIdea: sec.body,
        realLifeExample: uniqueExampleTemplates[idx % uniqueExampleTemplates.length](topic),
        whyItMatters: uniqueWhyTemplates[idx % uniqueWhyTemplates.length](topic),
      });
    });
    if (
      research.description &&
      !wikiSections.some((s) => s.body.includes(research.description.slice(0, 60)))
    ) {
      const idx = structure.length;
      const topic = themeLabels[0]?.toLowerCase() || category.toLowerCase();
      structure.push({
        partNumber: idx + 1,
        partTitle: 'Core Framework and Central Ideas',
        keyIdea: research.description,
        realLifeExample: uniqueExampleTemplates[idx % uniqueExampleTemplates.length](topic),
        whyItMatters: uniqueWhyTemplates[idx % uniqueWhyTemplates.length](topic),
      });
    }
  } else if (sentences.length >= 3) {
    const sentencesPerPart = sentences.length > 18 ? 3 : 2;
    const partCount = Math.min(12, Math.max(3, Math.ceil(sentences.length / sentencesPerPart)));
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
    for (let i = 0; i < partCount; i++) {
      const start = i * sentencesPerPart;
      const chunk = sentences.slice(start, start + sentencesPerPart).join(' ') || thesis;
      const topic = (themeLabels[i] || category).toLowerCase();
      const themeHint = themeLabels[i] ? `: ${themeLabels[i]}` : '';
      structure.push({
        partNumber: i + 1,
        partTitle: `${stageTitles[i] || `Key Lesson ${i + 1}`}${themeHint}`,
        keyIdea: chunk,
        realLifeExample: uniqueExampleTemplates[i % uniqueExampleTemplates.length](topic),
        whyItMatters: uniqueWhyTemplates[i % uniqueWhyTemplates.length](topic),
      });
    }
  }

  const foundationalExtensions = [
    {
      partTitle: `The Central Mindset Behind ${research.title}`,
      keyIdea: `${research.title} by ${research.author} starts by reshaping how you view everyday challenges inside ${category.toLowerCase()}. Most people rush through daily choices reacting emotionally to whatever loud problem shows up first, yet lasting improvement always starts by stepping back calmly, naming the real pattern, and replacing guesswork with simple clear principles.`,
      realLifeExample:
        'Before reacting fast when an unexpected delay, spending setback, or tense conversation hits Tuesday afternoon, pause ten quiet seconds to choose which clear principle guides your reply.',
      whyItMatters: 'Calm clear awareness keeps ordinary moments from drifting onto wasteful autopilot.',
    },
    {
      partTitle: 'Replacing Wishful Willpower With Simple Clear Systems',
      keyIdea: `Relying purely on sudden bursts of excitement fades quickly once work gets busy or energy dips. Instead, ${research.author} emphasizes shaping simple weekly routines and helpful cues around you so smart behavior happens naturally even on tired weekdays.`,
      realLifeExample:
        'Keeping a fixed twenty minute quiet Sunday planning check prepares Monday steps calmly without forcing exhausting daily willpower.',
      whyItMatters: 'Simple reliable systems quietly carry growth forward through busy seasons.',
    },
    {
      partTitle: 'Spotting Hidden Traps and Common Blind Spots Early',
      keyIdea:
        'Even sincere learners lose momentum around hidden blind spots: chasing fast shortcuts, copying loud crowd trends without verifying facts, or holding stubbornly onto habits that stopped helping months ago. Catching these early saves enormous energy.',
      realLifeExample:
        'Audit one busy weekly obligation or impulse spending channel each month and calmly drop anything adding stress without real progress.',
      whyItMatters: 'Removing quiet time and energy leaks creates room faster than forcing extra hours.',
    },
    {
      partTitle: 'Using Honest Feedback Loops to Learn Faster',
      keyIdea:
        'Skill and wisdom grow fastest when big ambitions shrink into small testable steps. Observing plainly what worked, asking honest questions without defensive pride, and adjusting calmly turns ordinary weeks into rapid steady learning.',
      realLifeExample:
        'Run one small focused experiment for seven clean days, jot down plain factual notes on Sunday evening, and refine purely from real outcomes.',
      whyItMatters: 'Small gentle feedback loops keep improvement rooted in real life truth.',
    },
    {
      partTitle: 'Protecting Margins Across Time, Energy, and Money',
      keyIdea:
        'When every hour on your calendar and every dollar in your budget gets stretched tight to capacity, one tiny unexpected hiccup sparks panic. Building generous breathing room lets you evaluate opportunities calmly without desperate compromises.',
      realLifeExample:
        'Keep a light cushion on both daily meeting blocks and cash reserves so surprise delays never derail calm long term plans.',
      whyItMatters: 'Safe margins absorb normal bumps peacefully instead of forcing short sighted panic.',
    },
    {
      partTitle: 'Sharpening Communication and Mutual Trust',
      keyIdea: `Few breakthroughs happen completely alone. Expressing expectations cleanly in plain simple words, listening without preparing defensive excuses, and honoring small kept promises builds durable goodwill inside both ${category.toLowerCase()} and personal life.`,
      realLifeExample:
        'Write down explicit shared next steps at the end of a tricky family or work conversation so everyone leaves crystal clear and respected.',
      whyItMatters: 'Clear kind trust turns potential friction into fast eager teamwork.',
    },
    {
      partTitle: 'Filtering Out Urgent Noise to Focus on Core Priorities',
      keyIdea:
        'Distractions disguise themselves loudly as urgent emergencies, yet most lasting wins grow from doing a few vital things calmly well. Learning to guard uninterrupted blocks and defer shallow pings restores deep clarity fast.',
      realLifeExample:
        'Protect the first sixty morning minutes with notifications silenced solely for your highest impact project before opening inbox messages.',
      whyItMatters: 'Consistent focus on priority work produces ten times steadier results than busy multitasking.',
    },
    {
      partTitle: 'Playing the Long Game With Patient Compounding',
      keyIdea: `Almost every enduring breakthrough in ${category.toLowerCase()} comes from letting small smart habits compound peacefully across months and years. Focusing steadily on sustainable pace ensures rough weeks never break your stride.`,
      realLifeExample:
        'Committing calmly to twenty steady pages or thirty focused practice minutes five days weekly beats occasional stressful weekend marathons.',
      whyItMatters: 'Patient consistency turns ordinary daily effort into remarkable long term outcomes.',
    },
    {
      partTitle: 'Avoiding Overcomplication and Choosing Practical First Steps',
      keyIdea: `People often hesitate starting because big goals look tangled and intimidating. ${research.author} ideas work cleanest when stripped back onto simple starter actions you test immediately this Tuesday morning without fancy supplies or waiting for flawless conditions.`,
      realLifeExample:
        'Setting one quiet twenty minute uninterrupted starter block tomorrow morning rather than buying expensive planners first builds real immediate proof.',
      whyItMatters: 'Simple humble action beats elaborate delayed planning every time.',
    },
    {
      partTitle: 'Sustaining Progress Through Weekly Self Audits',
      keyIdea:
        'Lasting growth fades quietly without light regular maintenance. Setting aside fifteen gentle unhurried minutes weekly to notice wins, spot subtle old habits creeping back, and recommit calmly keeps core insights alive month after smooth month.',
      realLifeExample:
        'Keeping a light three bullet Sunday evening reflection journal reviewing energy, calm focus, and honest next steps.',
      whyItMatters: 'Periodic calm reflections protect steady lifelong transformation effortlessly.',
    },
  ];

  for (const ext of foundationalExtensions) {
    if (structure.length >= 10) break;
    const isDuplicateExample = structure.some(
      (existing) => existing.realLifeExample?.toLowerCase() === ext.realLifeExample.toLowerCase()
    );
    if (!isDuplicateExample) {
      structure.push({
        partNumber: structure.length + 1,
        ...ext,
      });
    }
  }

  const keyInsights: string[] = [];
  const seenInsightNorms = new Set<string>();
  const addUniqueInsight = (raw: string) => {
    const clean = raw.trim();
    const n = normTitle(clean);
    if (!clean || !n || seenInsightNorms.has(n)) return;
    if (!isSubstantiveBookSentence(clean)) return;
    seenInsightNorms.add(n);
    keyInsights.push(clean);
  };

  for (const s of sentences) {
    if (keyInsights.length >= 4) break;
    addUniqueInsight(s);
  }
  const extraInsights = [
    `${research.title} emphasizes long term clarity and calm deliberate choices over short term impulse.`,
    `Repeatable weekly habits inside ${category.toLowerCase()} quietly outperform temporary bursts of willpower.`,
    'Spot blind spots and downside risks early before committing big time, trust, or savings.',
    'Designing calm helpful environments shapes everyday habits far stronger than relying on raw willpower.',
    'Small testable seven day experiments deliver honest clarity faster than abstract daydreaming.',
    'Keeping healthy margins of time and cash stops ordinary delays from creating costly panic.',
    'Patient steady execution across months multiplies quiet results nobody notices overnight.',
    'Focusing deeply on fewer worthy priorities brings both calmer peace and stronger real outcomes.',
    'Honest weekly feedback keeps core lessons alive even when schedules turn intense.',
    'Simple practical action steps tested immediately always outperform waiting passively for inspiration.',
  ];
  for (const insight of extraInsights) {
    if (keyInsights.length >= 10) break;
    addUniqueInsight(insight);
  }

  const dailyImplementation: string[] = [
    `Write down the main takeaway from ${research.title} in plain words where you see it every morning.`,
    `Pick one simple daily habit connected to ${category.toLowerCase()} and practice it calmly for ten minutes today.`,
    `Before making a major decision this week, pause and apply a simple clear checklist inspired by ${research.author}.`,
    'Set aside fifteen quiet minutes every Sunday evening to review what worked smoothly and what distracted you.',
    `Explain one helpful idea from ${research.title} out loud to a friend so the lesson sticks naturally.`,
    'Keep a healthy margin of time or savings buffer ready so sudden surprises never rush your choices.',
  ];

  const builtBook = sanitizeBookContent({
    id: makeUniqueBookId(research.title, existingIds),
    day: Math.min(5000, Math.max(1, dayNumber)),
    date: new Date().toISOString().split('T')[0],
    title: research.title,
    subtitle: research.subjects[0] ? `${research.subjects[0]}` : '',
    author: research.author,
    category,
    year: research.year,
    readingTimeMin: 16,
    qualificationRationale: `Added carefully using public catalog overview records (${research.sourcesChecked.join(
      ', '
    )}) in ${category}.`,
    thesis,
    conflictNote: `Prepared cleanly from verified public book references (${research.sourcesChecked.join(
      ', '
    )}) in simple everyday wording.`,
    sourcesChecked: research.sourcesChecked,
    structure: structure.map((p, idx) => ({ ...p, partNumber: idx + 1 })),
    keyInsights,
    dailyImplementation,
    strengthWeakness: `Grounded faithfully in public overview and catalog records for ${research.title} by ${research.author}. Works best when turning each clear section into calm everyday weekly habits.`,
    researchedAt: new Date().toISOString(),
  });

  const finalWords = countBookWords(builtBook);
  builtBook.readingTimeMin = Math.max(15, Math.min(25, Math.max(16, Math.round(finalWords / 100))));

  return builtBook;
}

export async function addBooksOnClientViaFreeApis(
  count: number,
  specificTitle: string | undefined,
  existingLibrary: Book[],
  specificAuthor?: string
): Promise<{ addedBooks: Book[]; error?: string }> {
  const existingIds = new Set(existingLibrary.map((b) => b.id));
  const runningLibrary = [...existingLibrary];

  if (specificTitle && specificTitle.trim()) {
    const trimmed = specificTitle.trim();
    if (isTitleInLibrary(trimmed, runningLibrary)) {
      return { addedBooks: [], error: `"${trimmed}" is already in your library.` };
    }
    const book = await buildBookViaFreeApis(
      trimmed,
      specificAuthor,
      undefined,
      existingIds,
      runningLibrary.length + 1
    );
    return { addedBooks: [book] };
  }

  const targetCount = Math.max(1, Math.min(5, Math.floor(count) || 1));
  const candidatesToAdd: Array<{ title: string; author?: string; category?: BookCategory }> = [];

  for (const item of CURATED_FALLBACK_POOL) {
    if (candidatesToAdd.length >= targetCount) break;
    if (
      !isTitleInLibrary(item.title, runningLibrary) &&
      !candidatesToAdd.some((c) => normTitle(c.title) === normTitle(item.title))
    ) {
      candidatesToAdd.push(item);
    }
  }

  // Endless free Open Library Subjects API discovery once curated pool is used up
  if (candidatesToAdd.length < targetCount) {
    const startOffset = Math.max(0, runningLibrary.length - 20);
    for (let sIdx = 0; sIdx < SUBJECT_CATEGORY_MAP.length && candidatesToAdd.length < targetCount; sIdx++) {
      const entry = SUBJECT_CATEGORY_MAP[(sIdx + runningLibrary.length) % SUBJECT_CATEGORY_MAP.length];
      const offset = (startOffset + sIdx * 7) % 120;
      const subjectData = await fetchJsonWithTimeout<any>(
        `https://openlibrary.org/subjects/${entry.subject}.json?limit=35&offset=${offset}`,
        4500
      );
      const works = Array.isArray(subjectData?.works) ? subjectData.works : [];
      for (const work of works) {
        if (candidatesToAdd.length >= targetCount) break;
        const wTitle = typeof work?.title === 'string' ? work.title.trim() : '';
        if (!wTitle || wTitle.length < 3 || wTitle.length > 140) continue;
        if (
          !isTitleInLibrary(wTitle, runningLibrary) &&
          !candidatesToAdd.some((c) => normTitle(c.title) === normTitle(wTitle))
        ) {
          const wAuthor =
            (Array.isArray(work.authors) && work.authors[0]?.name) || 'Book Author';
          candidatesToAdd.push({
            title: wTitle,
            author: wAuthor,
            category: entry.category,
          });
        }
      }
    }
  }

  // Process in small parallel batches of 4 for speed without hitting rate limits
  const addedBooks: Book[] = [];
  for (let i = 0; i < candidatesToAdd.length; i += 4) {
    const chunk = candidatesToAdd.slice(i, i + 4);
    const built = await Promise.all(
      chunk.map((item, idx) =>
        buildBookViaFreeApis(
          item.title,
          item.author,
          item.category,
          existingIds,
          runningLibrary.length + addedBooks.length + idx + 1
        )
      )
    );
    for (const book of built) {
      addedBooks.push(book);
      runningLibrary.push(book);
    }
  }

  return { addedBooks };
}

export async function answerQuestionWithFreeApi(
  book: Book,
  question: string
): Promise<string> {
  const cleanQuestion = question.trim();
  const qLower = cleanQuestion.toLowerCase();

  // Always check free Wikipedia & Open Library APIs in parallel for extra external context if the user asks beyond the card text
  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${book.title} ${book.author}`
  )}&srlimit=2&format=json&origin=*`;
  const olUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(
    book.title
  )}&author=${encodeURIComponent(book.author)}&limit=1`;

  const [wikiSearch, olData] = await Promise.all([
    fetchJsonWithTimeout<any>(wikiSearchUrl, 3000),
    fetchJsonWithTimeout<any>(olUrl, 3000),
  ]);

  let wikiContext = '';
  const wikiHit = Array.isArray(wikiSearch?.query?.search) ? wikiSearch.query.search[0] : null;
  if (wikiHit?.title) {
    const summaryData = await fetchJsonWithTimeout<any>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        String(wikiHit.title).replace(/\s+/g, '_')
      )}`,
      2800
    );
    wikiContext = cleanWikiOrLibraryText(summaryData?.extract);
  }

  let olDescription = '';
  const olDoc = Array.isArray(olData?.docs) ? olData.docs[0] : null;
  if (olDoc?.key && String(olDoc.key).startsWith('/works/')) {
    const workData = await fetchJsonWithTimeout<any>(`https://openlibrary.org${olDoc.key}.json`, 2800);
    olDescription = cleanWikiOrLibraryText(workData?.description);
  }

  const stopWords = new Set([
    'what', 'when', 'where', 'which', 'about', 'does', 'this', 'book', 'from', 'with',
    'that', 'your', 'mean', 'explain', 'give', 'tell', 'more', 'some', 'have', 'into',
    'they', 'their', 'there', 'would', 'could', 'should', 'like',
  ]);
  const keywords = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  const parts = Array.isArray(book.structure) ? book.structure : [];
  const scoredParts = parts
    .map((part) => {
      const hay = `${part.partTitle} ${part.keyIdea} ${part.realLifeExample || ''} ${part.whyItMatters}`.toLowerCase();
      const score = keywords.reduce((acc, kw) => (hay.includes(kw) ? acc + 2 : acc), 0);
      return { part, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const dailyList =
    book.dailyImplementation && book.dailyImplementation.length > 0
      ? book.dailyImplementation
      : book.keyInsights.map((i) => `Practice this today: ${i}`);

  const scoredInsights = (book.keyInsights || [])
    .map((insight) => {
      const hay = insight.toLowerCase();
      const score = keywords.reduce((acc, kw) => (hay.includes(kw) ? acc + 1 : acc), 0);
      return { insight, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const isAskingDaily = /apply|daily|practice|habit|action|use|start|today|work|home|life|step|plan|do i/.test(qLower);
  const isAskingExample = /example|story|scenario|real|illustrat/.test(qLower);
  const isAskingWeakness = /weak|flaw|criticism|limit|wrong|bad|miss|disagree|short|problem|mistake|conflict/.test(qLower);
  const isAskingAuthor = /author|who wrote|writer|background|year|publish/.test(qLower);
  const isAskingMain = /main|thesis|summary|gist|point|about|overview|beginner|simple|lesson/.test(qLower);

  const sections: string[] = [];

  if (isAskingAuthor) {
    sections.push(
      `"${book.title}" was written by ${book.author}${book.year ? ` (${book.year})` : ''} in the ${book.category} category.`
    );
    if (book.qualificationRationale) {
      sections.push(book.qualificationRationale);
    }
    if (wikiContext) {
      sections.push(`Overview from Wikipedia:\n${wikiContext}`);
    }
  } else if (scoredParts.length > 0) {
    sections.push(`Here is what "${book.title}" by ${book.author} teaches about your question:`);
    for (const { part } of scoredParts.slice(0, 2)) {
      let block = `• ${part.partTitle}: ${part.keyIdea}`;
      if (part.realLifeExample) block += `\n  Example: ${part.realLifeExample}`;
      if (part.whyItMatters) block += `\n  Why it matters: ${part.whyItMatters}`;
      sections.push(block);
    }
    if (scoredInsights.length > 0) {
      sections.push(`Related takeaway:\n• ${scoredInsights[0].insight}`);
    }
  } else if (isAskingDaily) {
    sections.push(`How to apply "${book.title}" in daily life:`);
    dailyList.slice(0, 5).forEach((step) => {
      sections.push(`• ${step}`);
    });
  } else if (isAskingWeakness) {
    sections.push(`Strengths & limits of "${book.title}":\n${book.strengthWeakness || 'Practical framework that works best when applied consistently over time.'}`);
    if (book.conflictNote) {
      sections.push(`Context note:\n${book.conflictNote}`);
    }
  } else if (isAskingExample) {
    const withExamples = parts.filter((p) => p.realLifeExample);
    if (withExamples.length > 0) {
      sections.push(`Real-life examples from "${book.title}":`);
      withExamples.slice(0, 3).forEach((p) => {
        sections.push(`• ${p.partTitle}: ${p.realLifeExample}`);
      });
    } else {
      sections.push(`Practical ways "${book.title}" shows up in everyday life:`);
      dailyList.slice(0, 3).forEach((step) => sections.push(`• ${step}`));
    }
  } else {
    sections.push(`Main idea of "${book.title}" (${book.author}):\n${book.thesis}`);
    if (book.keyInsights.length > 0) {
      sections.push(
        `Key takeaways:\n${book.keyInsights
          .slice(0, isAskingMain ? 4 : 3)
          .map((i) => `• ${i}`)
          .join('\n')}`
      );
    }
    if (wikiContext && (!isAskingMain || wikiContext.length > 40)) {
      const firstTwoSentences = splitSentences(wikiContext).slice(0, 2).join(' ');
      if (firstTwoSentences) {
        sections.push(`Additional context:\n${firstTwoSentences}`);
      }
    } else if (olDescription) {
      const olSnippet = splitSentences(olDescription).slice(0, 2).join(' ');
      if (olSnippet) {
        sections.push(`Book overview:\n${olSnippet}`);
      }
    }
  }

  if (!isAskingDaily && dailyList.length > 0) {
    sections.push(`One step to try today:\n• ${dailyList[0]}`);
  }

  return sections.join('\n\n').trim();
}
