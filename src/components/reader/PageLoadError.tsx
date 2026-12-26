interface PageLoadErrorProps {
  pageNumber: number;
  onRetry: () => void;
  logicalPage?: number;
  compact?: boolean;
}

export default function PageLoadError({
  pageNumber,
  onRetry,
  logicalPage,
  compact = false,
}: PageLoadErrorProps) {
  return (
    <div
      data-logical-page={logicalPage}
      className={
        compact
          ? 'w-full py-16 bg-white dark:bg-[#18181b] amoled:bg-[#0a0a0c] border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 flex flex-col items-center justify-center gap-3 text-center'
          : 'w-full py-24 flex flex-col items-center justify-center gap-3 text-center'
      }
    >
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Page {pageNumber} failed to load from upstream CDN.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className={
          compact
            ? 'px-3 py-1.5 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-white dark:border-zinc-700 amoled:bg-zinc-900 amoled:border-zinc-800 rounded-lg transition-colors cursor-pointer'
            : 'px-3 py-1.5 text-xs font-semibold bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-white dark:border-zinc-700 amoled:bg-zinc-900 amoled:border-zinc-800 rounded-lg transition-colors cursor-pointer'
        }
      >
        Retry Page {pageNumber}
      </button>
    </div>
  );
}
