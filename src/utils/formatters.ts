import { Book, BookCategory } from '../types';

export function formatBookMarkdown(book: Book): string {
  let md = `**${book.title} by ${book.author}**\n`;
  md += `*${book.thesis}*\n\n`;

  md += `**Summary**\n`;
  book.structure.forEach((part) => {
    md += `* **Part ${part.partNumber}: ${part.partTitle}**\n`;
    md += `  * ${part.keyIdea}\n`;
    if (part.realLifeExample) {
      md += `  * Example: ${part.realLifeExample}\n`;
    }
    md += `  * Takeaway: ${part.whyItMatters}\n`;
  });

  md += `\n**Key Takeaways**\n`;
  book.keyInsights.forEach((insight, idx) => {
    md += `${idx + 1}. ${insight}\n`;
  });

  if (book.dailyImplementation && book.dailyImplementation.length > 0) {
    md += `\n**Implement in Daily Life**\n`;
    book.dailyImplementation.forEach((step, idx) => {
      md += `${idx + 1}. ${step}\n`;
    });
  }

  md += `\n**Strengths & Limits**\n`;
  md += `${book.strengthWeakness}\n`;

  return md;
}

export type ShareSnippetFormat = 'social' | 'detailed';

export function getShortBookShareId(book: Pick<Book, 'id' | 'day'>): string {
  if (typeof book.day === 'number' && book.day >= 1 && book.day <= 20) {
    return String(book.day);
  }
  return book.id;
}

export function buildBookShareUrl(book: Pick<Book, 'id' | 'day' | 'title'>): string {
  const shortId = encodeURIComponent(getShortBookShareId(book));
  if (
    typeof window === 'undefined' ||
    !window.location?.origin ||
    window.location.origin === 'null'
  ) {
    return `/?book=${shortId}`;
  }
  return `${window.location.origin}/?book=${shortId}`;
}

export function getSharedBookIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('book');
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

function pickConciseSentence(text: string, maxLength: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const firstSentenceMatch = cleaned.match(/^.+?[.!?](?=\s|$)/);
  const candidate = firstSentenceMatch ? firstSentenceMatch[0].trim() : cleaned;

  if (candidate.length <= maxLength) {
    return candidate;
  }

  const sliced = candidate.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const safeSlice = lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${safeSlice.replace(/[,;:]+$/, '')}…`;
}

export function formatBookShareSnippet(
  book: Book,
  format: ShareSnippetFormat = 'social',
  shareUrl?: string
): string {
  const resolvedUrl = shareUrl || buildBookShareUrl(book);
  const insights = book.keyInsights || [];

  if (format === 'detailed') {
    const insightLines = insights
      .map((item, idx) => `${idx + 1}. ${item}`)
      .join('\n');

    return [
      `"${book.title}" by ${book.author}`,
      '',
      `Thesis: ${book.thesis}`,
      '',
      'Key Takeaways:',
      insightLines,
      '',
      `Read the full summary: ${resolvedUrl}`,
    ].join('\n');
  }

  const thesisHook = pickConciseSentence(book.thesis, 145);
  const standoutInsight = pickConciseSentence(
    insights[0] || book.structure?.[0]?.whyItMatters || '',
    135
  );

  const lines = [`"${book.title}" by ${book.author}: ${thesisHook}`];
  if (standoutInsight) {
    lines.push(`Key takeaway: ${standoutInsight}`);
  }
  lines.push(`Read the full summary: ${resolvedUrl}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below when Clipboard API is restricted
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function getCategoryBadgeStyle(category: BookCategory): {
  bg: string;
  text: string;
  border: string;
  accent: string;
} {
  switch (category) {
    case 'Investing':
    case 'Finance':
      return {
        bg: 'bg-[#34C759]/10',
        text: 'text-[#248A3D]',
        border: 'border-[#34C759]/25',
        accent: '#248A3D',
      };
    case 'Entrepreneurship':
    case 'Business':
      return {
        bg: 'bg-[#007AFF]/10',
        text: 'text-[#007AFF]',
        border: 'border-[#007AFF]/25',
        accent: '#007AFF',
      };
    default:
      return {
        bg: 'bg-[#F2F2F7]',
        text: 'text-[#6E6E73]',
        border: 'border-black/[0.08]',
        accent: '#6E6E73',
      };
  }
}

export interface CoverDesign {
  bgGradient: string;
  textColor: string;
  authorColor: string;
  accentBorder: string;
  motif: string;
  stageBg: string;
  motifStroke: string;
  motifFill: string;
}

const DIVERSE_COVER_PALETTES: CoverDesign[] = [
  {
    // 1. Deep Cobalt Sapphire
    bgGradient: 'from-[#1B4F9C] to-[#0E2B5C]',
    textColor: '#FFFFFF',
    authorColor: '#D6E6FF',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'coins',
    stageBg: 'from-[#EDF3FC] to-[#DFE9FA]',
    motifStroke: '#1B4F9C',
    motifFill: '#96B9F2',
  },
  {
    // 2. Emerald Forest
    bgGradient: 'from-[#166D52] to-[#0C4030]',
    textColor: '#FFFFFF',
    authorColor: '#C8F0E2',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'orbit',
    stageBg: 'from-[#ECF8F3] to-[#DAF1E7]',
    motifStroke: '#166D52',
    motifFill: '#8BD3BA',
  },
  {
    // 3. Terracotta Crimson
    bgGradient: 'from-[#B54338] to-[#78241C]',
    textColor: '#FFFFFF',
    authorColor: '#FADAD7',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'duality',
    stageBg: 'from-[#FCF1F0] to-[#F6DFDD]',
    motifStroke: '#B54338',
    motifFill: '#E39B94',
  },
  {
    // 4. Warm Amber Saffron
    bgGradient: 'from-[#B86814] to-[#7D4208]',
    textColor: '#FFFFFF',
    authorColor: '#FCE8CE',
    accentBorder: 'rgba(255,255,255,0.24)',
    motif: 'crest',
    stageBg: 'from-[#FDF5EB] to-[#F8E7D2]',
    motifStroke: '#B86814',
    motifFill: '#E6B37A',
  },
  {
    // 5. Deep Velvet Plum
    bgGradient: 'from-[#6D357D] to-[#421B4D]',
    textColor: '#FFFFFF',
    authorColor: '#EFD7F7',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'lattice',
    stageBg: 'from-[#F7EFFB] to-[#ECDDF5]',
    motifStroke: '#6D357D',
    motifFill: '#CA9AD8',
  },
  {
    // 6. Peacock Teal
    bgGradient: 'from-[#0E7480] to-[#074850]',
    textColor: '#FFFFFF',
    authorColor: '#C9F1F6',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'loop',
    stageBg: 'from-[#EBF8FA] to-[#D8F0F3]',
    motifStroke: '#0E7480',
    motifFill: '#88CDD6',
  },
  {
    // 7. Burgundy Rosewood
    bgGradient: 'from-[#8C2847] to-[#571429]',
    textColor: '#FFFFFF',
    authorColor: '#FAD5E0',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'diagonal',
    stageBg: 'from-[#FBF0F3] to-[#F4DDE4]',
    motifStroke: '#8C2847',
    motifFill: '#D98CA3',
  },
  {
    // 8. Sunset Tangerine Flame
    bgGradient: 'from-[#C84E1D] to-[#872E0C]',
    textColor: '#FFFFFF',
    authorColor: '#FFE1D3',
    accentBorder: 'rgba(255,255,255,0.24)',
    motif: 'orbit',
    stageBg: 'from-[#FDF2EC] to-[#F8E2D6]',
    motifStroke: '#C84E1D',
    motifFill: '#EA9E7E',
  },
  {
    // 9. Midnight Indigo Iris
    bgGradient: 'from-[#423D9E] to-[#262366]',
    textColor: '#FFFFFF',
    authorColor: '#DDD9FC',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'gears',
    stageBg: 'from-[#F1F0FC] to-[#E3E1FA]',
    motifStroke: '#423D9E',
    motifFill: '#9F9BE6',
  },
  {
    // 10. Sage Olive Moss
    bgGradient: 'from-[#4A6B36] to-[#2C421F]',
    textColor: '#FFFFFF',
    authorColor: '#DCEBD1',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'matrix',
    stageBg: 'from-[#F2F7EE] to-[#E4EFE0]',
    motifStroke: '#4A6B36',
    motifFill: '#A6C493',
  },
  {
    // 11. Cerulean Ocean Azure
    bgGradient: 'from-[#0069BA] to-[#004178]',
    textColor: '#FFFFFF',
    authorColor: '#D2EBFF',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'loop',
    stageBg: 'from-[#ECF6FF] to-[#DAECFD]',
    motifStroke: '#0069BA',
    motifFill: '#88BFEF',
  },
  {
    // 12. Roasted Chestnut Copper
    bgGradient: 'from-[#7E4A25] to-[#4E2C13]',
    textColor: '#FFFFFF',
    authorColor: '#F3DFCF',
    accentBorder: 'rgba(255,255,255,0.24)',
    motif: 'crest',
    stageBg: 'from-[#F9F3EE] to-[#EFE4DA]',
    motifStroke: '#7E4A25',
    motifFill: '#CFA688',
  },
  {
    // 13. Steel Nordic Slate
    bgGradient: 'from-[#35516E] to-[#1D3145]',
    textColor: '#FFFFFF',
    authorColor: '#D2E2F2',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'matrix',
    stageBg: 'from-[#EFF4F8] to-[#E0EAF2]',
    motifStroke: '#35516E',
    motifFill: '#95B0CB',
  },
  {
    // 14. Marigold Bronze Gold
    bgGradient: 'from-[#9A7114] to-[#634607]',
    textColor: '#FFFFFF',
    authorColor: '#FAF0CA',
    accentBorder: 'rgba(255,255,255,0.24)',
    motif: 'coins',
    stageBg: 'from-[#FBF7E9] to-[#F5ECCF]',
    motifStroke: '#9A7114',
    motifFill: '#D9BC72',
  },
  {
    // 15. Berry Magenta Mulberry
    bgGradient: 'from-[#913067] to-[#5B1A3F]',
    textColor: '#FFFFFF',
    authorColor: '#F9D8EB',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'duality',
    stageBg: 'from-[#FBF0F6] to-[#F4DEEB]',
    motifStroke: '#913067',
    motifFill: '#D892B9',
  },
  {
    // 16. Juniper Pine Teal
    bgGradient: 'from-[#1F6A63] to-[#10403B]',
    textColor: '#FFFFFF',
    authorColor: '#CBEFE9',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'diagonal',
    stageBg: 'from-[#ECF8F6] to-[#D9F0EC]',
    motifStroke: '#1F6A63',
    motifFill: '#8AC9C3',
  },
  {
    // 17. Coral Garnet Punch
    bgGradient: 'from-[#C7384F] to-[#821E2E]',
    textColor: '#FFFFFF',
    authorColor: '#FFD9DF',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'gears',
    stageBg: 'from-[#FDF0F2] to-[#F8DEE2]',
    motifStroke: '#C7384F',
    motifFill: '#E892A0',
  },
  {
    // 18. Graphite Obsidian Gold
    bgGradient: 'from-[#2C2C2E] to-[#141416]',
    textColor: '#FFFFFF',
    authorColor: '#D8D8DE',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'monolith',
    stageBg: 'from-[#F1F1F5] to-[#E5E5EC]',
    motifStroke: '#2C2C2E',
    motifFill: '#AEAEB6',
  },
];

function hashTitleToPaletteIndex(title: string): number {
  const clean = (title || 'book').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % DIVERSE_COVER_PALETTES.length;
}

export function getBookCoverDesign(title: string, _category: BookCategory): CoverDesign {
  const t = title.toLowerCase();

  if (t.includes('psychology of money')) return DIVERSE_COVER_PALETTES[0];
  if (t.includes('atomic habits')) return DIVERSE_COVER_PALETTES[1];
  if (t.includes('zero to one')) return DIVERSE_COVER_PALETTES[17];
  if (t.includes('thinking, fast and slow') || t.includes('thinking fast and slow')) return DIVERSE_COVER_PALETTES[2];
  if (t.includes('intelligent investor')) return DIVERSE_COVER_PALETTES[9];
  if (t.includes('principles')) return DIVERSE_COVER_PALETTES[12];
  if (t.includes('high output')) return DIVERSE_COVER_PALETTES[8];
  if (t.includes('lean startup')) return DIVERSE_COVER_PALETTES[10];
  if (t.includes('poor charlie') || t.includes('munger')) return DIVERSE_COVER_PALETTES[11];
  if (t.includes('hard thing')) return DIVERSE_COVER_PALETTES[6];
  if (t.includes('never split')) return DIVERSE_COVER_PALETTES[16];
  if (t.includes('antifragile')) return DIVERSE_COVER_PALETTES[4];
  if (t.includes('good to great')) return DIVERSE_COVER_PALETTES[3];
  if (t.includes('most important thing')) return DIVERSE_COVER_PALETTES[5];
  if (t.includes('shoe dog')) return DIVERSE_COVER_PALETTES[7];
  if (t.includes('deep work')) return DIVERSE_COVER_PALETTES[15];
  if (t.includes('naval ravikant')) return DIVERSE_COVER_PALETTES[13];
  if (t.includes('influence')) return DIVERSE_COVER_PALETTES[14];
  if (t.includes('search for meaning')) return {
    bgGradient: 'from-[#9A512B] to-[#5F2E14]',
    textColor: '#FFFFFF',
    authorColor: '#FADEC9',
    accentBorder: 'rgba(255,255,255,0.24)',
    motif: 'crest',
    stageBg: 'from-[#FBF2EC] to-[#F3E1D6]',
    motifStroke: '#9A512B',
    motifFill: '#DFA586',
  };
  if (t.includes('random walk')) return {
    bgGradient: 'from-[#116487] to-[#083D54]',
    textColor: '#FFFFFF',
    authorColor: '#CBEBF8',
    accentBorder: 'rgba(255,255,255,0.22)',
    motif: 'coins',
    stageBg: 'from-[#ECF7FB] to-[#D8EEF7]',
    motifStroke: '#116487',
    motifFill: '#87C5DF',
  };

  // Every custom or additional book deterministically receives a rich, distinct studio palette
  return DIVERSE_COVER_PALETTES[hashTitleToPaletteIndex(title)];
}
