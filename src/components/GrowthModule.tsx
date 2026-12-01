import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { TrendingUp, ChevronDown, ChevronUp, Sparkles, BookOpen, Layers } from 'lucide-react';
import { Book } from '../types';
import { ReadStatusMap } from '../utils/readingStorage';

interface GrowthModuleProps {
  readStatusMap: ReadStatusMap;
  books?: Book[];
}

interface CompoundPoint {
  dateKey: string;
  date: string;
  booksAddedToday: number;
  cumulativeBooks: number;
  compoundGrowthPct: number;
  linearBaselinePct: number;
  multiplierLabel: string;
}

const COMPOUND_RATE_PER_BOOK = 0.08; // Each deep book compounds your toolkit +8% over prior books

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function computeCompoundPct(cumulativeBooks: number): number {
  if (cumulativeBooks <= 0) return 0;
  return Number(((Math.pow(1 + COMPOUND_RATE_PER_BOOK, cumulativeBooks) - 1) * 100).toFixed(1));
}

function getTransformationStage(completedCount: number): {
  title: string;
  description: string;
} {
  if (completedCount === 0) {
    return {
      title: 'Starting Baseline',
      description: 'Mark your first book as read to start compounding mindset, focus, and money habits.',
    };
  }
  if (completedCount <= 2) {
    return {
      title: 'Foundation Built',
      description: 'Core mental models and simple daily habits are beginning to reshape how you make choices.',
    };
  }
  if (completedCount <= 5) {
    return {
      title: 'Visible Compounding',
      description: 'Ideas across multiple books are connecting together, lifting daily focus and clearer judgment.',
    };
  }
  if (completedCount <= 11) {
    return {
      title: 'Deep Habit Shift',
      description: 'Cross topic lessons in wealth, behavior, and craft are actively stacking faster than linear learning.',
    };
  }
  return {
    title: 'Long Term Mastery',
    description: 'Deep cross discipline wisdom acts as a steady everyday compass across work, finances, and peace.',
  };
}

export const GrowthModule: React.FC<GrowthModuleProps> = ({ readStatusMap, books = [] }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const completedEntries = useMemo(() => {
    return Object.values(readStatusMap).filter((r) => r.read);
  }, [readStatusMap]);

  const completedCount = completedEntries.length;

  const { totalLessonsGained, totalActionsUnlocked } = useMemo(() => {
    if (completedCount === 0) {
      return { totalLessonsGained: 0, totalActionsUnlocked: 0 };
    }
    const readIds = new Set(completedEntries.map((r) => r.bookId));
    let insightsSum = 0;
    let actionsSum = 0;
    let matchedCount = 0;

    for (const book of books) {
      if (readIds.has(book.id)) {
        matchedCount++;
        insightsSum += Array.isArray(book.keyInsights) ? book.keyInsights.length : 8;
        actionsSum += Array.isArray(book.dailyImplementation) ? book.dailyImplementation.length : 6;
      }
    }

    const unmatched = Math.max(0, completedCount - matchedCount);
    return {
      totalLessonsGained: insightsSum + unmatched * 8,
      totalActionsUnlocked: actionsSum + unmatched * 6,
    };
  }, [completedEntries, completedCount, books]);

  const currentCompoundPct = useMemo(() => computeCompoundPct(completedCount), [completedCount]);
  const currentMultiplier = useMemo(
    () => Math.pow(1 + COMPOUND_RATE_PER_BOOK, completedCount).toFixed(2),
    [completedCount]
  );
  const stage = useMemo(() => getTransformationStage(completedCount), [completedCount]);

  // Build continuous cumulative compound curve (never resets to 0 on quiet days; compounds upward)
  const { timelineData, maxGrowthPct } = useMemo(() => {
    const dailyMap = new Map<string, number>();
    let earliestTimestamp: number | null = null;

    for (const record of completedEntries) {
      const parsed = record.readAt ? new Date(record.readAt) : new Date();
      const safeDate = isNaN(parsed.getTime()) ? new Date() : parsed;

      const localDay = parseLocalDay(safeDate);
      const key = toLocalDateKey(localDay);
      dailyMap.set(key, (dailyMap.get(key) || 0) + 1);

      const ts = localDay.getTime();
      if (earliestTimestamp === null || ts < earliestTimestamp) {
        earliestTimestamp = ts;
      }
    }

    const today = parseLocalDay(new Date());
    const sixDaysAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);

    const startDay =
      earliestTimestamp !== null && earliestTimestamp < sixDaysAgo.getTime()
        ? new Date(earliestTimestamp)
        : sixDaysAgo;

    const points: CompoundPoint[] = [];
    let runningBooks = 0;
    let peakPct = 0;

    const cursor = new Date(startDay.getTime());
    while (cursor.getTime() <= today.getTime()) {
      const key = toLocalDateKey(cursor);
      const addedToday = dailyMap.get(key) || 0;
      runningBooks += addedToday;

      const compoundGrowthPct = computeCompoundPct(runningBooks);
      const linearBaselinePct = Number((runningBooks * (COMPOUND_RATE_PER_BOOK * 100)).toFixed(1));
      if (compoundGrowthPct > peakPct) peakPct = compoundGrowthPct;

      points.push({
        dateKey: key,
        date: cursor.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        booksAddedToday: addedToday,
        cumulativeBooks: runningBooks,
        compoundGrowthPct,
        linearBaselinePct,
        multiplierLabel: `${Math.pow(1 + COMPOUND_RATE_PER_BOOK, runningBooks).toFixed(2)}x`,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      timelineData: points,
      maxGrowthPct: peakPct,
    };
  }, [completedEntries]);

  const yDomainMax = useMemo(() => {
    if (maxGrowthPct <= 0) return 20;
    if (maxGrowthPct < 20) return 25;
    return Math.ceil((maxGrowthPct * 1.15) / 5) * 5;
  }, [maxGrowthPct]);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-1">
      <div className="bg-white border border-black/[0.05] rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-all">
        {/* Clean Header Bar */}
        <div
          onClick={() => setIsCollapsed((prev) => !prev)}
          className="flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#007AFF]/10 flex items-center justify-center text-[#007AFF]">
              <TrendingUp className="w-4 h-4 stroke-[2.2]" />
            </div>
            <h2 className="text-[15px] sm:text-base font-semibold text-[#1D1D1F] tracking-tight">
              Compound Growth
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#34C759]/12 text-[#1F7A35] text-[12px] font-semibold tabular-nums">
              +{currentCompoundPct}% improved ({currentMultiplier}x)
            </span>
            <span className="text-[13px] text-[#6E6E73] tabular-nums">
              · {completedCount} {completedCount === 1 ? 'book' : 'books'} read
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsCollapsed((prev) => !prev);
            }}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F5F5F7] hover:bg-[#E5E5EA] text-[12px] font-medium text-[#1D1D1F] transition-colors cursor-pointer"
          >
            <span>{isCollapsed ? 'Show Graph' : 'Hide'}</span>
            {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Expanded Compound Growth Dashboard + Curve */}
        {!isCollapsed && (
          <div className="pt-4 mt-3.5 border-t border-black/[0.06] space-y-4">
            {/* 3 Personal Change & Improvement Readouts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#F5F5F7]/80 border border-black/[0.04] px-3.5 py-2.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#007AFF]/12 text-[#007AFF] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#6E6E73]">Personal Improvement</p>
                  <p className="text-[16px] font-bold text-[#1D1D1F] tabular-nums">
                    +{currentCompoundPct}%{' '}
                    <span className="text-[12px] font-semibold text-[#007AFF]">
                      ({currentMultiplier}x edge)
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#F5F5F7]/80 border border-black/[0.04] px-3.5 py-2.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#34C759]/12 text-[#248A3D] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#6E6E73]">What You Gained</p>
                  <p className="text-[14px] font-bold text-[#1D1D1F] tabular-nums">
                    {totalLessonsGained} insights · {totalActionsUnlocked} daily habits
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#F5F5F7]/80 border border-black/[0.04] px-3.5 py-2.5 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#5856D6]/12 text-[#5856D6] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#6E6E73]">Growth Stage</p>
                  <p className="text-[13px] font-semibold text-[#1D1D1F] truncate">
                    {stage.title}
                  </p>
                  <p className="text-[11px] text-[#6E6E73] line-clamp-1">{stage.description}</p>
                </div>
              </div>
            </div>

            {/* Compound Curve Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6E73] px-1">
              <span>{stage.description}</span>
              <div className="flex items-center gap-4 shrink-0">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                  <span className="w-3 h-0.5 bg-[#007AFF] rounded-full inline-block" />
                  Compound Growth
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t-2 border-dashed border-[#86868B] inline-block" />
                  Linear Pace
                </span>
              </div>
            </div>

            {/* Compound Growth Chart */}
            <div className="w-full transition-all duration-300">
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart
                  data={timelineData}
                  margin={{ top: 10, right: 14, left: -12, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="appleCompoundCurveGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#007AFF" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#007AFF" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="#86868B"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(0,0,0,0.08)' }}
                    minTickGap={16}
                  />
                  <YAxis
                    stroke="#86868B"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(0,0,0,0.08)' }}
                    domain={[0, yDomainMax]}
                    tickFormatter={(val) => `+${val}%`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload as CompoundPoint;
                        return (
                          <div className="bg-[#1D1D1F] text-white px-3.5 py-2.5 rounded-xl text-xs shadow-lg space-y-1">
                            <p className="text-[11px] text-[#AEAEB2] font-medium">
                              {data.date} · {data.cumulativeBooks}{' '}
                              {data.cumulativeBooks === 1 ? 'book' : 'books'} completed
                            </p>
                            <p className="font-semibold text-[#64D2FF] tabular-nums">
                              Compound Growth: +{data.compoundGrowthPct}% ({data.multiplierLabel})
                            </p>
                            <p className="text-[11px] text-[#AEAEB2] tabular-nums">
                              Linear baseline: +{data.linearBaselinePct}%
                              {data.booksAddedToday > 0
                                ? ` · +${data.booksAddedToday} added on this day`
                                : ''}
                            </p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="linearBaselinePct"
                    name="Linear Pace"
                    stroke="#8E8E93"
                    strokeWidth={1.6}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="compoundGrowthPct"
                    name="Compound Growth"
                    stroke="#007AFF"
                    strokeWidth={2.75}
                    fillOpacity={1}
                    fill="url(#appleCompoundCurveGrad)"
                    dot={(props: any) => {
                      const { cx, cy, payload } = props;
                      if (!payload || payload.booksAddedToday <= 0) {
                        return <circle key={props.key} cx={cx} cy={cy} r={0} fill="transparent" />;
                      }
                      return (
                        <circle
                          key={props.key}
                          cx={cx}
                          cy={cy}
                          r={4}
                          fill="#007AFF"
                          stroke="#FFFFFF"
                          strokeWidth={1.75}
                        />
                      );
                    }}
                    activeDot={{ r: 6, fill: '#007AFF', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
