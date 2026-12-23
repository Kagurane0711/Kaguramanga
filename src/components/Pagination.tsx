import { ChevronLeft, ChevronRight } from 'lucide-react';
import PageJumpControl from './PageJumpControl.tsx';

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (targetPage: number) => void;
  showJump?: boolean;
  hideWhenSinglePage?: boolean;
}

const BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg text-zinc-800 dark:text-zinc-200 hover:border-zinc-950 dark:hover:border-zinc-400 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer';

export default function Pagination({
  page,
  totalPages,
  onPageChange,
  showJump = true,
  hideWhenSinglePage = true,
}: PaginationProps) {
  if (hideWhenSinglePage && totalPages <= 1) {
    return null;
  }

  return (
    <div className="flex items-center justify-center gap-4 pt-4">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className={BUTTON_CLASS}
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Previous</span>
      </button>

      {showJump ? (
        <PageJumpControl page={page} totalPages={totalPages} onJump={onPageChange} />
      ) : (
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 font-mono-nums">
          Page {page} of {totalPages}
        </span>
      )}

      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className={BUTTON_CLASS}
      >
        <span>Next</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
