import React from 'react';
import { Book, PendingBookDownload } from '../types';
import { BookCover } from './BookCover';
import { BookArtworkBackdrop } from './BookArtworkBackdrop';
import { getBookCoverDesign } from '../utils/formatters';
import { ReadStatusMap } from '../utils/readingStorage';
import { Check, Loader2 } from 'lucide-react';

interface BookGridProps {
  books: Book[];
  totalBooksCount: number;
  readStatusMap: ReadStatusMap;
  pendingDownloads?: PendingBookDownload[];
  onSelectBookForPreview: (book: Book) => void;
  onToggleRead: (bookId: string, category: string) => void;
}

export const BookGrid: React.FC<BookGridProps> = ({
  books,
  totalBooksCount,
  readStatusMap,
  pendingDownloads = [],
  onSelectBookForPreview,
  onToggleRead,
}) => {
  const completedCount = Object.values(readStatusMap).filter((r) => r.read).length;
  const progressPct =
    totalBooksCount > 0 ? Math.round((completedCount / totalBooksCount) * 100) : 0;

  const unreadBooks = books.filter((b) => !readStatusMap[b.id]?.read);
  const completedBooks = books.filter((b) => !!readStatusMap[b.id]?.read);

  const renderBookCard = (book: Book, isRead: boolean) => {
    const design = getBookCoverDesign(book.title, book.category);

    return (
      <div
        key={book.id}
        onClick={() => onSelectBookForPreview(book)}
        className={`group bg-white rounded-2xl border border-black/[0.05] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:shadow-[0_12px_28px_rgba(0,0,0,0.07)] transition-all duration-200 cursor-pointer flex flex-col ${
          isRead ? 'opacity-85 hover:opacity-100' : ''
        }`}
      >
        {/* Graphical Artwork Stage Behind the Book */}
        <div
          className={`relative bg-gradient-to-b ${design.stageBg} pt-6 pb-5 px-4 flex items-center justify-center overflow-hidden`}
        >
          <BookArtworkBackdrop
            motif={design.motif}
            strokeColor={design.motifStroke}
            fillColor={design.motifFill}
          />

          {/* Top-right completion tick button (40px tap zone) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRead(book.id, book.category);
            }}
            className="absolute top-2 right-2 z-20 w-9 h-9 flex items-center justify-center rounded-full cursor-pointer"
            title={isRead ? 'Completed' : 'Mark as read'}
            aria-label={isRead ? 'Marked as read' : 'Mark as read'}
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-all shadow-xs ${
                isRead
                  ? 'bg-[#34C759] text-white'
                  : 'bg-white/85 hover:bg-white text-[#86868B] hover:text-[#1D1D1F] backdrop-blur-md border border-black/[0.06]'
              }`}
            >
              <Check className={`w-3.5 h-3.5 ${isRead ? 'stroke-[3]' : 'stroke-[2.2]'}`} />
            </span>
          </button>

          {/* Book Cover seated in front of graphical backdrop */}
          <div className="relative z-10">
            <BookCover
              book={book}
              isRead={isRead}
              size="sm"
              showDetailsUnderneath={false}
            />
          </div>
        </div>

        {/* Clean Book Info Footer */}
        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-1 bg-white">
          <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1D1D1F] leading-snug line-clamp-2 group-hover:text-[#007AFF] transition-colors">
            {book.title}
          </h3>
          <p className="text-[12px] text-[#6E6E73] line-clamp-1">
            {book.author}
          </p>
        </div>
      </div>
    );
  };

  const renderPendingCard = (pending: PendingBookDownload) => {
    const pct = Math.max(0, Math.min(100, Math.round(pending.progress)));

    return (
      <div
        key={pending.tempId}
        id={pending.tempId === pendingDownloads[0]?.tempId ? 'pending-book-card' : undefined}
        aria-disabled="true"
        tabIndex={-1}
        className="bg-[#F2F2F7] rounded-2xl border border-black/[0.07] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] select-none pointer-events-none cursor-not-allowed flex flex-col"
      >
        {/* Loading & Percentage Bar Directly Above the Gray Book */}
        <div className="bg-[#E5E5EA] px-3 py-2 border-b border-black/[0.06] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#3A3A3C]">
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <Loader2 className="w-3 h-3 animate-spin text-[#6E6E73] shrink-0" />
              <span className="truncate">{pending.statusLabel || 'Downloading'}</span>
            </span>
            <span className="tabular-nums font-bold text-[#1D1D1F] shrink-0">
              {pct}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-black/[0.09] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#6E6E73] rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Neutral Gray Book Stage */}
        <div className="relative bg-gradient-to-b from-[#ECECEF] to-[#E2E2E7] pt-5 pb-4 px-4 flex items-center justify-center overflow-hidden">
          <div className="relative w-26 h-38 rounded-r-xl rounded-l-[3px] bg-gradient-to-br from-[#B8B8BE] to-[#8E8E93] p-3.5 flex flex-col justify-between shadow-sm border border-black/10 opacity-85">
            <div className="absolute left-0 top-0 bottom-0 w-3 bg-black/10 pointer-events-none" />
            <div className="my-auto pl-1.5 pr-1 text-left">
              <p className="font-editorial font-semibold text-[10px] leading-snug line-clamp-4 text-white/95">
                {pending.title}
              </p>
            </div>
            <div className="pt-2 border-t border-white/25 pl-1.5">
              <span className="text-[9px] font-medium tracking-wide truncate block text-white/80">
                {pending.author || 'Downloading...'}
              </span>
            </div>
          </div>
        </div>

        {/* Muted Gray Footer */}
        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-1 bg-[#F2F2F7]">
          <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#6E6E73] leading-snug line-clamp-2">
            {pending.title}
          </h3>
          <p className="text-[12px] text-[#8E8E93] line-clamp-1">
            Downloading summary ({pct}%)
          </p>
        </div>
      </div>
    );
  };

  const scrollToPending = () => {
    const el = document.getElementById('pending-book-card');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-8">
      {/* Clean Editorial Library Heading */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-xl sm:text-2xl font-bold text-[#1D1D1F] tracking-tight">
            Library
          </h2>
          {pendingDownloads.length > 0 && (
            <button
              type="button"
              onClick={scrollToPending}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E5E5EA] hover:bg-[#D8D8DF] text-[#3A3A3C] text-[12px] font-medium cursor-pointer transition-colors"
            >
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>
                Downloading {pendingDownloads.length} ({Math.round(pendingDownloads[0].progress)}%)
              </span>
            </button>
          )}
        </div>
        <span className="text-[13px] text-[#6E6E73] tabular-nums">
          {books.length} {books.length === 1 ? 'book' : 'books'}
        </span>
      </div>

      {/* Unread + Newly Downloading Books Grid (Unread Always Sorted Above Completed) */}
      {(unreadBooks.length > 0 || pendingDownloads.length > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {unreadBooks.map((book) => renderBookCard(book, false))}
          {pendingDownloads.map((pending) => renderPendingCard(pending))}
        </div>
      )}

      {/* Completed / Read Books Moved Downwards */}
      {completedBooks.length > 0 && (
        <section className="space-y-4 pt-2">
          {(unreadBooks.length > 0 || pendingDownloads.length > 0) && (
            <div className="flex items-center justify-between border-t border-black/[0.06] pt-5">
              <span className="text-[13px] font-semibold text-[#6E6E73] flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#34C759] stroke-[2.6]" />
                <span>Completed</span>
              </span>
              <span className="text-[12px] text-[#86868B] tabular-nums">
                {completedBooks.length} {completedBooks.length === 1 ? 'book' : 'books'}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {completedBooks.map((book) => renderBookCard(book, true))}
          </div>
        </section>
      )}

      {/* Bottom Books Completed Bar (clean & thumb-friendly on mobile) */}
      <section className="pt-2">
        <div className="bg-white rounded-2xl border border-black/[0.05] p-4 sm:p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#34C759]/15 text-[#248A3D] flex items-center justify-center shrink-0">
              <Check className="w-4 h-4 stroke-[2.5]" />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[#1D1D1F]">
                Books Completed
              </p>
              <p className="text-[12px] text-[#6E6E73] tabular-nums">
                {completedCount} of {totalBooksCount} read
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:w-64">
            <div className="flex-1 h-2 bg-[#F2F2F7] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#34C759] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-[13px] font-semibold text-[#1D1D1F] tabular-nums w-9 text-right">
              {progressPct}%
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
