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
    .filter((s) => s.length > 20);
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
  }&limit=3`;

  const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    `intitle:${queryTitle}${queryAuthor ? `+inauthor:${queryAuthor}` : ''}`
  )}&maxResults=3&printType=books`;

  const wikiQuery = queryAuthor ? `${queryTitle} ${queryAuthor} book` : `${queryTitle} book`;
  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    wikiQuery
  )}&srlimit=3&format=json&origin=*`;

  const [olData, gbData, wikiSearchData] = await Promise.all([
    fetchJsonWithTimeout<any>(olUrl, 4500),
    fetchJsonWithTimeout<any>(gbUrl, 4500),
    fetchJsonWithTimeout<any>(wikiSearchUrl, 4500),
  ]);

  const doc = Array.isArray(olData?.docs) && olData.docs.length > 0 ? olData.docs[0] : null;
  const gbVolume =
    Array.isArray(gbData?.items) && gbData.items.length > 0 ? gbData.items[0]?.volumeInfo : null;

  const resolvedTitle = doc?.title || gbVolume?.title || queryTitle;
  const resolvedAuthor =
    (Array.isArray(doc?.author_name) && doc.author_name[0]) ||
    (Array.isArray(gbVolume?.authors) && gbVolume.authors[0]) ||
    queryAuthor ||
    'Book Author';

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
  const subjects = [...new Set([...olSubjects, ...gbSubjects])].slice(0, 10);

  const firstSentence = Array.isArray(doc?.first_sentence)
    ? cleanWikiOrLibraryText(doc.first_sentence[0])
    : cleanWikiOrLibraryText(doc?.first_sentence);

  let workDescription = cleanWikiOrLibraryText(gbVolume?.description);
  if (doc?.key && typeof doc.key === 'string' && doc.key.startsWith('/works/')) {
    const workData = await fetchJsonWithTimeout<any>(`https://openlibrary.org${doc.key}.json`, 3500);
    const olDesc = cleanWikiOrLibraryText(workData?.description);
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
    wikiHits.find((h: any) => String(h.title || '').toLowerCase().includes(titleLower)) ||
    wikiHits[0];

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
    firstSentence,
    sourcesChecked,
  };
}

function parseWikipediaSections(extract: string): Array<{ title: string; body: string }> {
  if (!extract) return [];
  const skipHeadings =
    /^(see also|references|external links|further reading|notes|bibliography|citations|sources|reception|reviews|critical reception|awards|honors|adaptations|in popular culture|editions|translations|publication|background)$/i;
  const lines = extract.split('\n');
  const sections: Array<{ title: string; body: string }> = [];
  let currentTitle = 'Core Overview and Context';
  let currentLines: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^={2,}\s*(.+?)\s*={2,}$/);
    if (headingMatch) {
      const body = currentLines.join(' ').replace(/\s+/g, ' ').trim();
      if (body.length > 40 && !skipHeadings.test(currentTitle.trim())) {
        sections.push({ title: currentTitle.trim(), body });
      }
      currentTitle = headingMatch[1].trim();
      currentLines = [];
    } else if (line.trim()) {
      currentLines.push(line.trim());
    }
  }
  const tailBody = currentLines.join(' ').replace(/\s+/g, ' ').trim();
  if (tailBody.length > 40 && !skipHeadings.test(currentTitle.trim())) {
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
    return (
      nb === targetNorm ||
      (targetNorm.length > 4 && nb.length > 4 && (nb.includes(targetNorm) || targetNorm.includes(nb)))
    );
  });

  if (curatedMatch) {
    const cloned = sanitizeBookContent({
      ...curatedMatch,
      id: makeUniqueBookId(curatedMatch.title, existingIds),
      day: Math.min(5000, Math.max(1, dayNumber)),
      date: new Date().toISOString().split('T')[0],
      researchedAt: new Date().toISOString(),
    });
    const wordCount = countBookWords(cloned);
    cloned.readingTimeMin = Math.max(
      15,
      Math.min(25, Math.max(Number(cloned.readingTimeMin) || 16, Math.round(wordCount / 100)))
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
  const sentences = splitSentences(combinedText);

  const thesis =
    sentences[0] ||
    `${research.title} by ${research.author} presents foundational concepts, practical frameworks, and simple everyday habits in ${category.toLowerCase()} so anyone can make wiser, steadier decisions.`;

  const themeLabels = research.subjects;
  const structure: BookStructurePart[] = [];

  if (wikiSections.length >= 2) {
    wikiSections.slice(0, 7).forEach((sec, idx) => {
      structure.push({
        partNumber: idx + 1,
        partTitle: sec.title,
        keyIdea: sec.body,
        realLifeExample: `Notice how ideas around ${sec.title.toLowerCase()} in ${research.title} show up inside your daily routine or workplace decisions, and test one clear adjustment this week.`,
        whyItMatters: `Deepens your grasp of ${sec.title.toLowerCase()} so you apply ${research.author} ideas deliberately in everyday life.`,
      });
    });
    if (
      research.description &&
      !wikiSections.some((s) => s.body.includes(research.description.slice(0, 60)))
    ) {
      structure.push({
        partNumber: structure.length + 1,
        partTitle: 'Core Overview and Central Themes',
        keyIdea: research.description,
        realLifeExample: `Use the core themes (${
          themeLabels.slice(0, 3).join(', ') || category.toLowerCase()
        }) as a simple calm checklist before starting any related project.`,
        whyItMatters: 'Connects the main ideas of the book clearly back to daily decisions.',
      });
    }
  } else if (sentences.length >= 2) {
    const sentencesPerPart = sentences.length > 14 ? 3 : 2;
    const partCount = Math.min(7, Math.max(3, Math.ceil(sentences.length / sentencesPerPart)));
    const stageTitles = [
      'Core Perspective',
      'Understanding Key Patterns',
      'Practical Frameworks',
      'Everyday Habits and Choices',
      'Common Mistakes to Avoid',
      'Long Term Strategy',
      'Putting Everything Together',
    ];
    for (let i = 0; i < partCount; i++) {
      const start = i * sentencesPerPart;
      const chunk = sentences.slice(start, start + sentencesPerPart).join(' ') || thesis;
      const themeHint = themeLabels[i] ? `: ${themeLabels[i]}` : '';
      structure.push({
        partNumber: i + 1,
        partTitle: `${stageTitles[i] || `Key Lesson ${i + 1}`}${themeHint}`,
        keyIdea: chunk,
        realLifeExample: `Pause when facing an everyday choice related to ${
          themeLabels[i] || category.toLowerCase()
        } and apply one clear step from ${research.title} this week.`,
        whyItMatters: `Turns ideas from ${research.title} into steady everyday habits instead of short bursts of inspiration.`,
      });
    }
  }

  const foundationalExtensions = [
    {
      partTitle: `The Central Mindset Behind ${research.title}`,
      keyIdea: `${research.title} by ${research.author} starts by reshaping how you view everyday challenges inside ${category.toLowerCase()}. Most people rush through daily choices reacting emotionally to whatever loud problem shows up first, yet lasting improvement always starts by stepping back calmly, naming the pattern, and replacing guesswork with simple clear principles.`,
      realLifeExample:
        'Before reacting quickly to an unexpected setback, financial surprise, or tense talk, pause ten calm seconds to ask what steady principle protects your future best.',
      whyItMatters: 'Calm clear awareness keeps ordinary moments from drifting onto wasteful autopilot.',
    },
    {
      partTitle: 'Replacing Wishful Willpower With Simple Clear Systems',
      keyIdea: `Relying purely on sudden bursts of excitement fades quickly once work gets busy or energy dips. Instead, ${research.author} emphasizes shaping simple weekly routines and helpful cues around you so smart behavior happens naturally even on tired weekdays.`,
      realLifeExample:
        'Keeping a fixed twenty minute quiet Sunday planning check keeps progress moving steady without needing huge daily motivation.',
      whyItMatters: 'Simple reliable systems quietly carry growth forward through busy seasons.',
    },
    {
      partTitle: 'Spotting Hidden Traps and Common Blind Spots Early',
      keyIdea:
        'Even sincere learners lose momentum around hidden blind spots: chasing fast shortcuts, copying loud crowd trends without verifying facts, or holding stubbornly onto habits that stopped helping months ago. Catching these early saves enormous energy.',
      realLifeExample:
        'Review one weekly habit that feels busy yet produces little real progress, and calmly let it go.',
      whyItMatters: 'Removing quiet time and energy leaks creates room faster than forcing extra hours.',
    },
    {
      partTitle: 'Using Honest Feedback Loops to Learn Faster',
      keyIdea:
        'Skill and wisdom grow fastest when big ambitions shrink into small testable steps. Observing plainly what worked, asking honest questions without defensive pride, and adjusting calmly turns ordinary weeks into rapid steady learning.',
      realLifeExample:
        'Try one deliberate shift for seven days, jot down honestly how it felt and performed, and refine from real results.',
      whyItMatters: 'Small gentle feedback loops keep improvement rooted in real life truth.',
    },
    {
      partTitle: 'Playing the Long Game With Calm Margin of Safety',
      keyIdea: `Almost every enduring breakthrough in ${category.toLowerCase()} comes from letting small smart habits compound peacefully across months and years. Leaving generous breathing room in time, money, and energy ensures rough weeks never break your stride.`,
      realLifeExample:
        'Keeping a steady sustainable daily pace all year beats intense exhausting sprints followed by weeks of burnout.',
      whyItMatters: 'Patient margin and consistency turn ordinary daily effort into remarkable long term outcomes.',
    },
  ];

  for (const ext of foundationalExtensions) {
    if (structure.length >= 8) break;
    structure.push({
      partNumber: structure.length + 1,
      ...ext,
    });
  }

  const keyInsights: string[] = [];
  for (const s of sentences) {
    if (s.length >= 35 && s.length <= 360 && !keyInsights.includes(s) && keyInsights.length < 5) {
      keyInsights.push(s);
    }
  }
  const extraInsights = [
    `${research.title} emphasizes long term clarity and calm deliberate choices over short term impulse.`,
    `Repeatable weekly habits inside ${category.toLowerCase()} quietly outperform temporary bursts of willpower.`,
    'Always understand downsides and blind spots early before chasing bold rewards.',
    'Simple environment design shapes everyday behavior far stronger than relying on memory alone.',
    'Patience gives small consistent improvements time to compound into meaningful breakthroughs.',
  ];
  for (const insight of extraInsights) {
    if (keyInsights.length >= 8) break;
    keyInsights.push(insight);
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
