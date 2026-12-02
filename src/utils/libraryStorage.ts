import { Book } from '../types';
import { countBookWords, hasProseHyphens, sanitizeBookContent } from './textSanitizer';

export const CURRENT_BOOK_QUALITY_VERSION = 3;

const STORAGE_KEY = 'read_a_book_permanent_library_v1';

/**
 * Retrieve all permanently stored books from browser localStorage
 */
export function getStoredLibrary(): Book[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.error('Failed to read library from localStorage:', err);
  }
  return [];
}

/**
 * Persist the entire library array permanently to browser localStorage
 */
export function saveStoredLibrary(books: Book[]): void {
  try {
    if (!Array.isArray(books)) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
  } catch (err) {
    console.error('Failed to save library to localStorage:', err);
  }
}

/**
 * Normalizes title for deduplication comparison
 */
export function normalizeTitle(title: string): string {
  return (title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const CORRUPT_OR_TRIVIA_PATTERN =
  /50\s*f\*?cks\s*off\s*course|50\s*fucks\s*off\s*course|new\s+york\s+times\s+(and\s+globe|best\s*seller|bestseller)|globe\s+and\s+mail\s+bestseller|is\s+a\s+\d{4}\s+non-fiction\s+book\s+by/i;

/**
 * Computes a deterministic richness score for a book summary so updated starter
 * and curated books with deeper structure, insights, and unique examples always
 * upgrade older or lower-quality copies.
 */
export function getBookDetailScore(book: Partial<Book> | null | undefined): number {
  if (!book) return 0;
  const structure = Array.isArray(book.structure) ? book.structure : [];
  const insights = Array.isArray(book.keyInsights) ? book.keyInsights : [];
  const daily = Array.isArray(book.dailyImplementation) ? book.dailyImplementation : [];

  const uniqueExamples = new Set(
    structure
      .map((p) => (p?.realLifeExample || '').trim().toLowerCase())
      .filter(Boolean)
  ).size;
  const uniqueWhy = new Set(
    structure
      .map((p) => (p?.whyItMatters || '').trim().toLowerCase())
      .filter(Boolean)
  ).size;
  const uniquePartTitles = new Set(
    structure
      .map((p) => (p?.partTitle || '').trim().toLowerCase())
      .filter(Boolean)
  ).size;

  const structureTextLen = structure.reduce(
    (sum, part) =>
      sum +
      (part?.partTitle?.length || 0) +
      (part?.keyIdea?.length || 0) +
      (part?.realLifeExample?.length || 0) +
      (part?.whyItMatters?.length || 0),
    0
  );
  const insightsTextLen = insights.reduce((sum, s) => sum + (s?.length || 0), 0);
  const dailyTextLen = daily.reduce((sum, s) => sum + (s?.length || 0), 0);
  const metaTextLen =
    (book.thesis?.length || 0) +
    (book.qualificationRationale?.length || 0) +
    (book.conflictNote?.length || 0) +
    (book.strengthWeakness?.length || 0);

  const hasGarbage =
    CORRUPT_OR_TRIVIA_PATTERN.test(book.title || '') ||
    CORRUPT_OR_TRIVIA_PATTERN.test(book.thesis || '') ||
    insights.some((i) => CORRUPT_OR_TRIVIA_PATTERN.test(i || ''));

  const cleanProseBonus = hasProseHyphens(book) ? 0 : 25000;
  const qualityBonus = hasGarbage ? -40000 : 10000;

  return (
    cleanProseBonus +
    qualityBonus +
    structure.length * 1000 +
    uniquePartTitles * 600 +
    uniqueExamples * 800 +
    uniqueWhy * 400 +
    insights.length * 150 +
    daily.length * 150 +
    structureTextLen +
    insightsTextLen +
    dailyTextLen +
    metaTextLen
  );
}

export function isBookRicher(candidate: Partial<Book>, current: Partial<Book>): boolean {
  return getBookDetailScore(candidate) > getBookDetailScore(current);
}

export function isCorruptedBookAlias(book: Partial<Book> | null | undefined): 'subtle-art' | 'rockefeller-38' | null {
  if (!book) return null;
  const idNorm = normalizeTitle(book.id || '');
  const titleNorm = normalizeTitle(book.title || '');
  const subNorm = normalizeTitle(book.subtitle || '');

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

export function findCanonicalBookMatch(
  book: Partial<Book> | null | undefined,
  canonicalBooks: Book[]
): Book | undefined {
  if (!book || !book.title) return undefined;
  const alias = isCorruptedBookAlias(book);
  if (alias === 'subtle-art') {
    const match = canonicalBooks.find((c) => normalizeTitle(c.title).includes('subtleartofnotgivingaf'));
    if (match) return match;
  }
  if (alias === 'rockefeller-38') {
    const match = canonicalBooks.find((c) => {
      const nc = normalizeTitle(c.title);
      return nc.includes('38letters') && nc.includes('rockefeller');
    });
    if (match) return match;
  }

  const norm = normalizeTitle(book.title);
  return canonicalBooks.find((c) => {
    if (book.id && c.id && c.id === book.id) return true;
    const nc = normalizeTitle(c.title);
    if (!nc || !norm) return false;
    return nc === norm || (norm.length > 5 && nc.length > 5 && (nc.includes(norm) || norm.includes(nc)));
  });
}

export function needsBookEnrichment(book: Partial<Book> | null | undefined): boolean {
  if (!book) return false;
  if (isCorruptedBookAlias(book) === 'subtle-art') return true;
  if (hasProseHyphens(book)) return true;

  const parts = Array.isArray(book.structure) ? book.structure : [];
  if (parts.length < 10 || (book.readingTimeMin || 0) < 15 || countBookWords(book) < 1150) {
    return true;
  }

  const insights = Array.isArray(book.keyInsights) ? book.keyInsights : [];
  if (insights.length < 10) return true;

  const partTitles = parts
    .map((p) => (p?.partTitle || '').trim().toLowerCase())
    .filter(Boolean);
  if (partTitles.length < parts.length || new Set(partTitles).size < parts.length) {
    return true;
  }

  const examples = parts
    .map((p) => (p?.realLifeExample || '').trim().toLowerCase())
    .filter(Boolean);
  if (examples.length < parts.length || new Set(examples).size < parts.length) {
    return true;
  }

  const whys = parts
    .map((p) => (p?.whyItMatters || '').trim().toLowerCase())
    .filter(Boolean);
  if (whys.length < parts.length || new Set(whys).size < Math.max(2, parts.length - 1)) {
    return true;
  }

  const titleNorm = normalizeTitle(book.title || '');
  if (titleNorm.includes('48lawsofpower')) {
    const joined = JSON.stringify(parts);
    if (parts.length < 16 || !joined.includes('Law 48')) {
      return true;
    }
  }
  if (titleNorm.includes('12rulesforlife') && parts.length < 12) {
    return true;
  }

  if (
    CORRUPT_OR_TRIVIA_PATTERN.test(book.title || '') ||
    CORRUPT_OR_TRIVIA_PATTERN.test(book.thesis || '') ||
    insights.some((i) => CORRUPT_OR_TRIVIA_PATTERN.test(i || '')) ||
    parts.some((p) => CORRUPT_OR_TRIVIA_PATTERN.test(p?.keyIdea || ''))
  ) {
    return true;
  }

  return false;
}

/**
 * Merges two book collections without duplicate titles or IDs,
 * preserving the richer more detailed version when duplicates exist.
 */
export function mergeLibraries(
  serverBooks: Book[],
  localBooks: Book[]
): { merged: Book[]; newForServer: Book[] } {
  const merged: Book[] = [];
  const newForServer: Book[] = [];
  const serverByNorm = new Map<string, number>();
  const existingIds = new Set<string>();

  const pushOrUpgrade = (rawBook: Book, recordForServer: boolean) => {
    if (!rawBook || !rawBook.title) return;
    const book = hasProseHyphens(rawBook) ? sanitizeBookContent(rawBook) : rawBook;
    const norm = normalizeTitle(book.title);
    const alias = isCorruptedBookAlias(book);

    // Avoid keeping a corrupted knockoff if the clean canonical book is also present
    let matchIdx = serverByNorm.get(norm);
    if (matchIdx === undefined && alias === 'subtle-art') {
      matchIdx = merged.findIndex(
        (m) => normalizeTitle(m.title).includes('subtleartofnotgivingaf') || isCorruptedBookAlias(m) === 'subtle-art'
      );
    } else if (matchIdx === undefined && alias === 'rockefeller-38') {
      matchIdx = merged.findIndex(
        (m) => normalizeTitle(m.title).includes('38letters') && normalizeTitle(m.title).includes('rockefeller')
      );
    }

    if (matchIdx === undefined || matchIdx < 0) {
      if (!existingIds.has(book.id)) {
        merged.push(book);
        if (recordForServer) newForServer.push(book);
        serverByNorm.set(norm, merged.length - 1);
        existingIds.add(book.id);
      }
    } else {
      const existingBook = merged[matchIdx];
      if (isBookRicher(book, existingBook)) {
        merged[matchIdx] = book;
        serverByNorm.set(normalizeTitle(book.title), matchIdx);
      }
    }
  };

  for (const sb of serverBooks) {
    pushOrUpgrade(sb, false);
  }
  for (const lb of localBooks) {
    pushOrUpgrade(lb, true);
  }

  return { merged, newForServer };
}

/**
 * Export library as JSON backup file to local device
 */
export function exportLibraryJson(books: Book[]): void {
  try {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(books, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadAnchor.setAttribute('download', `read-a-book-library-backup-${dateStr}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  } catch (err) {
    console.error('Failed to export library JSON:', err);
  }
}
