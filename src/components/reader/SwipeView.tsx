import type { TouchEvent as ReactTouchEvent } from 'react';
import type { FitMode, ReadingMode } from '../../store/readerPrefs.ts';
import type { ChapterImageItem } from '../../types/manga.ts';
import PageLoadError from './PageLoadError.tsx';
import { getPageSrc } from './readerUtils.ts';

interface SwipeViewProps {
  images: ChapterImageItem[];
  group: number[];
  activePageIndex: number;
  mode: ReadingMode;
  widthClass: string;
  fitMode: FitMode;
  zoom: number;
  isFullscreen: boolean;
  failedPages: Record<number, number>;
  onChangePage: (delta: number) => void;
  onRetryPage: (idx: number) => void;
  onMarkPageFailed: (idx: number) => void;
  onTouchStart: (e: ReactTouchEvent) => void;
  onTouchMove: (e: ReactTouchEvent) => void;
  onTouchEnd: (e: ReactTouchEvent) => void;
  onTouchCancel: () => void;
}

export default function SwipeView({
  images,
  group,
  activePageIndex,
  mode,
  widthClass,
  fitMode,
  zoom,
  isFullscreen,
  failedPages,
  onChangePage,
  onRetryPage,
  onMarkPageFailed,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
}: SwipeViewProps) {
  const isMultiSlice = group.length > 1;

  return (
    <div
      className={`w-full ${
        isFullscreen && fitMode === 'height' && !isMultiSlice ? 'max-w-none' : widthClass
      } flex flex-col items-center gap-4`}
    >
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchCancel}
        className={`relative w-full shrink-0 bg-zinc-100 dark:bg-zinc-900 amoled:bg-black touch-pan-y ${
          isFullscreen
            ? ''
            : 'border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-lg'
        } ${zoom > 1 ? 'overflow-x-auto overflow-y-hidden' : 'overflow-hidden'}`}
      >
        <div
          className={isMultiSlice ? 'flex flex-col items-center w-full' : 'w-full'}
          style={
            isMultiSlice && zoom !== 1
              ? { width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }
              : undefined
          }
        >
          {group.map((imgIdx) => {
            const imgItem = images[imgIdx];
            if ((failedPages[imgIdx] || 0) < 0) {
              return (
                <PageLoadError
                  key={`${imgItem?.image || imgIdx}-${imgIdx}-err`}
                  pageNumber={activePageIndex + 1}
                  onRetry={() => onRetryPage(imgIdx)}
                />
              );
            }
            return (
              <img
                key={`${imgItem?.image}-${imgIdx}-${failedPages[imgIdx] || 0}`}
                src={imgItem?.image ? getPageSrc(imgItem.image, failedPages[imgIdx] || 0) : ''}
                alt={imgItem?.title || `Page ${activePageIndex + 1}`}
                width={imgItem?.width}
                height={imgItem?.height}
                decoding="async"
                fetchPriority="high"
                referrerPolicy="no-referrer"
                onError={() => onMarkPageFailed(imgIdx)}
                style={
                  !isMultiSlice && zoom !== 1
                    ? { width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }
                    : undefined
                }
                className={
                  isMultiSlice
                    ? 'block w-full h-auto select-none'
                    : fitMode === 'width' || zoom !== 1
                      ? 'block mx-auto w-full h-auto select-none'
                      : isFullscreen
                        ? 'block mx-auto w-auto max-w-full max-h-[100dvh] h-auto object-contain select-none'
                        : 'block mx-auto w-auto max-w-full max-h-[85vh] h-auto object-contain select-none'
                }
              />
            );
          })}
        </div>

        <button
          type="button"
          aria-label={mode === 'swipe_rtl' ? 'Next page' : 'Previous page'}
          onClick={() => onChangePage(mode === 'swipe_rtl' ? 1 : -1)}
          className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize focus:outline-none"
        />
        <button
          type="button"
          aria-label={mode === 'swipe_rtl' ? 'Previous page' : 'Next page'}
          onClick={() => onChangePage(mode === 'swipe_rtl' ? -1 : 1)}
          className="absolute inset-y-0 right-0 w-1/3 cursor-e-resize focus:outline-none"
        />
      </div>
    </div>
  );
}
