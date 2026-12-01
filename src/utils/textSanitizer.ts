import { Book } from '../types';

const PHRASE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\blong-term\b/gi, 'long term'],
  [/\bshort-term\b/gi, 'short term'],
  [/\breal-life\b/gi, 'real life'],
  [/\breal-world\b/gi, 'real world'],
  [/\bstep-by-step\b/gi, 'step by step'],
  [/\bday-to-day\b/gi, 'day to day'],
  [/\bface-to-face\b/gi, 'face to face'],
  [/\bone-on-one\b/gi, 'one on one'],
  [/\b1-on-1s?\b/gi, 'one on one chats'],
  [/\bdecision-making\b/gi, 'decision making'],
  [/\bself-control\b/gi, 'self control'],
  [/\bself-awareness\b/gi, 'self awareness'],
  [/\bself-improvement\b/gi, 'self improvement'],
  [/\bself-discipline\b/gi, 'self discipline'],
  [/\bself-respect\b/gi, 'self respect'],
  [/\bself-interest\b/gi, 'self interest'],
  [/\bself-reliance\b/gi, 'self reliance'],
  [/\bself-doubt\b/gi, 'self doubt'],
  [/\bself-esteem\b/gi, 'self esteem'],
  [/\bfollow-up\b/gi, 'follow up'],
  [/\bfollow-through\b/gi, 'follow through'],
  [/\bcheck-in\b/gi, 'check in'],
  [/\bbuilt-in\b/gi, 'built in'],
  [/\bhands-on\b/gi, 'hands on'],
  [/\bone-time\b/gi, 'one time'],
  [/\bfull-time\b/gi, 'full time'],
  [/\bpart-time\b/gi, 'part time'],
  [/\bwell-known\b/gi, 'well known'],
  [/\bwell-rounded\b/gi, 'well rounded'],
  [/\blow-cost\b/gi, 'low cost'],
  [/\bhigh-cost\b/gi, 'high cost'],
  [/\blow-risk\b/gi, 'low risk'],
  [/\bhigh-risk\b/gi, 'high risk'],
  [/\bhigh-trust\b/gi, 'high trust'],
  [/\bhigh-stakes\b/gi, 'high stakes'],
  [/\bhigh-output\b/gi, 'high output'],
  [/\bfirst-level\b/gi, 'first level'],
  [/\bsecond-level\b/gi, 'second level'],
  [/\btrial-and-error\b/gi, 'trial and error'],
  [/\bback-and-forth\b/gi, 'back and forth'],
  [/\bword-of-mouth\b/gi, 'word of mouth'],
  [/\bupside-down\b/gi, 'upside down'],
  [/\bhead-to-head\b/gi, 'head to head'],
  [/\bpain-free\b/gi, 'pain free'],
  [/\bstress-free\b/gi, 'stress free'],
  [/\bdistraction-free\b/gi, 'distraction free'],
  [/\bnon-essential\b/gi, 'nonessential'],
  [/\bnon-perishable\b/gi, 'long lasting'],
  [/\bnon-linear\b/gi, 'nonlinear'],
  [/\bnon-fiction\b/gi, 'nonfiction'],
  [/\bnon-verbal\b/gi, 'nonverbal'],
  [/\bnon-human\b/gi, 'automated'],
  [/\bnon-negotiable\b/gi, 'nonnegotiable'],
  [/\banti-fragile\b/gi, 'antifragile'],
  [/\bco-founder(s)?\b/gi, 'cofounder$1'],
  [/\bco-worker(s)?\b/gi, 'coworker$1'],
  [/\be-commerce\b/gi, 'online commerce'],
  [/\be-mail\b/gi, 'email'],
  [/\bre-read\b/gi, 'reread'],
  [/\bre-evaluate\b/gi, 'reevaluate'],
  [/\bpre-order\b/gi, 'preorder'],
  [/\bpre-planned\b/gi, 'preplanned'],
  [/\bpre-committed\b/gi, 'precommitted'],
  [/\banti-social\b/gi, 'antisocial'],
  [/\b7-38-55\b/g, '7, 38, and 55'],
  [/\b24\/7\b/g, 'around the clock'],
];

/**
 * Removes hyphens and dashes (-, –, —) cleanly from summary prose while
 * keeping wording natural, clear, and readable for everyday readers.
 */
export function stripHyphensFromProse(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw;

  // Replace common compound phrases first so wording reads naturally
  for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // Convert time ranges like "9:00–10:30" or "9:00-10:30" -> "9:00 to 10:30"
  text = text.replace(/(\d{1,2}:\d{2})\s*[-–—]+\s*(\d{1,2}:\d{2})/g, '$1 to $2');

  // Convert number ranges like "15–20" or "3-6" -> "15 to 20"
  text = text.replace(/(\d+)\s*[-–—]+\s*(\d+)/g, '$1 to $2');

  // Convert parenthetical or spaced dashes ("word — explanation" / "word - word") -> ", "
  text = text.replace(/\s*[—–]+\s*/g, ', ');
  text = text.replace(/\s+-\s+/g, ', ');

  // Convert any remaining letter/number hyphens into spaces ("panic-sell" -> "panic sell", "7-day" -> "7 day")
  text = text.replace(/([a-zA-Z0-9])[-–—]+([a-zA-Z0-9])/g, '$1 $2');

  // Strip any leftover standalone dashes
  text = text.replace(/[-–—]+/g, ' ');

  // Tidy punctuation artifacts if dashes created double commas or comma before period
  text = text
    .replace(/,\s*,+/g, ',')
    .replace(/,\s*\./g, '.')
    .replace(/\(\s*,+/g, '(')
    .replace(/:\s*,+/g, ':')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return text;
}

export function hasProseHyphens(book: Partial<Book> | null | undefined): boolean {
  if (!book) return false;
  const dashRe = /[-–—]/;
  const fields: Array<string | undefined> = [
    book.subtitle,
    book.qualificationRationale,
    book.thesis,
    book.conflictNote,
    book.strengthWeakness,
    ...(Array.isArray(book.keyInsights) ? book.keyInsights : []),
    ...(Array.isArray(book.dailyImplementation) ? book.dailyImplementation : []),
  ];

  for (const field of fields) {
    if (typeof field === 'string' && dashRe.test(field)) {
      return true;
    }
  }

  if (Array.isArray(book.structure)) {
    for (const part of book.structure) {
      if (
        dashRe.test(part?.partTitle || '') ||
        dashRe.test(part?.keyIdea || '') ||
        dashRe.test(part?.realLifeExample || '') ||
        dashRe.test(part?.whyItMatters || '')
      ) {
        return true;
      }
    }
  }

  return false;
}

export function countBookWords(book: Partial<Book> | null | undefined): number {
  if (!book) return 0;
  let count = 0;
  const add = (text?: string) => {
    if (typeof text === 'string' && text.trim()) {
      count += text.trim().split(/\s+/).length;
    }
  };
  add(book.qualificationRationale);
  add(book.thesis);
  add(book.conflictNote);
  add(book.strengthWeakness);
  if (Array.isArray(book.structure)) {
    for (const p of book.structure) {
      add(p?.partTitle);
      add(p?.keyIdea);
      add(p?.realLifeExample);
      add(p?.whyItMatters);
    }
  }
  if (Array.isArray(book.keyInsights)) {
    for (const s of book.keyInsights) add(s);
  }
  if (Array.isArray(book.dailyImplementation)) {
    for (const s of book.dailyImplementation) add(s);
  }
  return count;
}

/**
 * Sanitizes all prose fields of a Book so zero hyphens or dashes appear anywhere
 * in its summary text, while strictly preserving structural fields like `id`,
 * `date`, and `category` ('Self-Growth').
 */
export function sanitizeBookContent<T extends Partial<Book>>(book: T): T {
  const cleanStructure = Array.isArray(book.structure)
    ? book.structure.map((part, idx) => ({
        partNumber: Number(part?.partNumber) || idx + 1,
        partTitle: stripHyphensFromProse(part?.partTitle || `Part ${idx + 1}`),
        keyIdea: stripHyphensFromProse(part?.keyIdea || ''),
        realLifeExample: part?.realLifeExample ? stripHyphensFromProse(part.realLifeExample) : '',
        whyItMatters: stripHyphensFromProse(part?.whyItMatters || ''),
      }))
    : [];

  const cleanInsights = Array.isArray(book.keyInsights)
    ? book.keyInsights.map((s) => stripHyphensFromProse(s)).filter(Boolean)
    : [];

  const cleanDaily = Array.isArray(book.dailyImplementation)
    ? book.dailyImplementation.map((s) => stripHyphensFromProse(s)).filter(Boolean)
    : [];

  return {
    ...book,
    subtitle: stripHyphensFromProse(book.subtitle || ''),
    qualificationRationale: stripHyphensFromProse(book.qualificationRationale || ''),
    thesis: stripHyphensFromProse(book.thesis || ''),
    conflictNote: stripHyphensFromProse(book.conflictNote || ''),
    strengthWeakness: stripHyphensFromProse(book.strengthWeakness || ''),
    structure: cleanStructure,
    keyInsights: cleanInsights,
    dailyImplementation: cleanDaily,
  };
}
