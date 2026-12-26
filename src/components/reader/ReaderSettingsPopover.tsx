import { useEffect, useRef, useState } from 'react';
import {
  Columns2,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  ScrollText,
  Settings,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useClickOutsideOrEscape } from '../../hooks/useClickOutsideOrEscape.ts';
import type { AutoScrollSpeed, PageWidth, ReadingMode } from '../../store/readerPrefs.ts';

export const AUTO_SCROLL_SPEEDS: readonly AutoScrollSpeed[] = [1, 2, 3, 4, 5];

interface ReaderSettingsPopoverProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  mode: ReadingMode;
  onModeChange: (nextMode: ReadingMode) => void;
  width: PageWidth;
  onWidthChange: (nextWidth: PageWidth) => void;
  fitMode: 'height' | 'width';
  onFitModeChange: (nextFit: 'height' | 'width') => void;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  onResetZoom: () => void;
  currentPage: number;
  totalPages: number;
  onJumpToPage: (pageNumber: number) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  autoScrollEnabled: boolean;
  onAutoScrollEnabledChange: (enabled: boolean) => void;
  autoScrollSpeed: AutoScrollSpeed;
  onAutoScrollSpeedChange: (speed: AutoScrollSpeed) => void;
}

export default function ReaderSettingsPopover({
  open,
  onToggle,
  onClose,
  mode,
  onModeChange,
  width,
  onWidthChange,
  fitMode,
  onFitModeChange,
  zoom,
  onZoomChange,
  onResetZoom,
  currentPage,
  totalPages,
  onJumpToPage,
  isFullscreen,
  onToggleFullscreen,
  autoScrollEnabled,
  onAutoScrollEnabledChange,
  autoScrollSpeed,
  onAutoScrollSpeedChange,
}: ReaderSettingsPopoverProps) {
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const isSwipeMode = mode === 'swipe_ltr' || mode === 'swipe_rtl';
  const [draftPage, setDraftPage] = useState(String(currentPage));

  useEffect(() => {
    setDraftPage(String(currentPage));
  }, [currentPage, totalPages]);

  const commitPageJump = (raw: number) => {
    if (!Number.isFinite(raw) || totalPages <= 0) return;
    const clamped = Math.max(1, Math.min(totalPages, Math.floor(raw)));
    setDraftPage(String(clamped));
    onJumpToPage(clamped);
  };

  useClickOutsideOrEscape({
    containerRef: settingsRef,
    active: open,
    onClose,
  });

  return (
    <div ref={settingsRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Reader settings"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
          open
            ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
            : 'bg-white text-zinc-700 border-zinc-300 hover:text-zinc-950 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:border-zinc-700 dark:hover:text-white amoled:bg-black amoled:border-zinc-800'
        }`}
      >
        <Settings className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Settings</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Reader settings"
          className="absolute right-0 mt-2 w-72 sm:w-80 bg-white dark:bg-[#18181b] amoled:bg-[#050507] border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 rounded-xl shadow-2xl p-4 space-y-4 z-50"
        >
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Reader Settings
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              Reading Mode
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'strip', label: 'Scroll', icon: ScrollText },
                  { id: 'swipe_ltr', label: 'Swipe L→R', icon: Columns2 },
                  { id: 'swipe_rtl', label: 'Swipe R→L', icon: Columns2 },
                ] as Array<{ id: ReadingMode; label: string; icon: typeof ScrollText }>
              ).map(({ id: modeId, label, icon: Icon }) => {
                const active = mode === modeId;
                return (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => onModeChange(modeId)}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="whitespace-nowrap">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              Page Width
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'compact', label: 'Compact' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'wide', label: 'Wide' },
                  { id: 'full', label: 'Full' },
                ] as Array<{ id: PageWidth; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onWidthChange(opt.id)}
                  className={`py-1.5 px-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                    width === opt.id
                      ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {isSwipeMode && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                Image Fit
              </span>
              <button
                type="button"
                onClick={() => onFitModeChange(fitMode === 'height' ? 'width' : 'height')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:border-zinc-400 transition-colors cursor-pointer"
              >
                {fitMode === 'height' ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Fit Height</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Fit Width</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              Zoom
            </span>
            <div className="inline-flex items-center bg-zinc-50 border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-800 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => onZoomChange(zoom - 0.15)}
                disabled={zoom <= 0.75}
                aria-label="Zoom out"
                className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetZoom}
                title="Reset zoom"
                className="px-2.5 text-[11px] font-mono-nums font-semibold text-zinc-800 dark:text-zinc-100 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => onZoomChange(zoom + 0.15)}
                disabled={zoom >= 2}
                aria-label="Zoom in"
                className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                Fullscreen
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                Press F to toggle
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onToggleFullscreen();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                isFullscreen
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exit</span>
                </>
              ) : (
                <>
                  <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enter</span>
                </>
              )}
            </button>
          </div>

          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                  Auto Scroll
                </p>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                  {mode === 'strip'
                    ? 'Show floating auto-scroll control'
                    : 'Available in Scroll mode'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoScrollEnabled}
                aria-label="Toggle auto scroll"
                onClick={() => onAutoScrollEnabledChange(!autoScrollEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  autoScrollEnabled ? 'bg-rose-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    autoScrollEnabled ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {autoScrollEnabled && mode === 'strip' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Scroll Speed
                </span>
                <div className="inline-flex items-center gap-1">
                  {AUTO_SCROLL_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onAutoScrollSpeedChange(spd)}
                      className={`px-2 py-1 text-[10px] font-mono-nums font-semibold rounded-md border transition-colors cursor-pointer ${
                        autoScrollSpeed === spd
                          ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                          : 'bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="reader-page-jump"
                  className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                >
                  Jump to Page
                </label>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitPageJump(Number(draftPage));
                    onClose();
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    id="reader-page-jump"
                    type="number"
                    min={1}
                    max={totalPages}
                    value={draftPage}
                    onChange={(e) => setDraftPage(e.target.value)}
                    aria-label="Page number"
                    className="w-14 px-2 py-1 text-[11px] font-mono-nums text-center bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 rounded-md focus:outline-none focus:border-rose-500"
                  />
                  <span className="text-[10px] font-mono-nums text-zinc-400">/ {totalPages}</span>
                  <button
                    type="submit"
                    className="px-2 py-1 text-[10px] font-semibold bg-zinc-950 text-white hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-md transition-colors cursor-pointer"
                  >
                    Go
                  </button>
                </form>
              </div>
              <input
                type="range"
                min={1}
                max={totalPages}
                value={currentPage}
                onChange={(e) => commitPageJump(Number(e.target.value))}
                aria-label="Page slider"
                className="w-full accent-rose-600 cursor-pointer h-1.5"
              />
            </div>
          )}

          <p className="hidden sm:block pt-1 text-[10px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
            Shortcuts: <span className="font-mono-nums">N</span>/<span className="font-mono-nums">P</span> chapter ·{' '}
            <span className="font-mono-nums">Space</span> auto-scroll ·{' '}
            <span className="font-mono-nums">F</span> fullscreen
          </p>
        </div>
      )}
    </div>
  );
}
