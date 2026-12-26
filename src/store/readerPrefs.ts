import { create } from 'zustand';

export type ReadingMode = 'strip' | 'swipe_ltr' | 'swipe_rtl';
export type PageWidth = 'compact' | 'standard' | 'wide' | 'full';
export type FitMode = 'height' | 'width';
export type AutoScrollSpeed = 1 | 2 | 3 | 4 | 5;
export type ReadingShelf = 'reading' | 'plan_to_read' | 'completed' | 'dropped';

export const SHELF_LABELS: Record<ReadingShelf, string> = {
  reading: 'Reading',
  plan_to_read: 'Plan to Read',
  completed: 'Completed',
  dropped: 'Dropped',
};

const READER_PREFS_KEY = 'kagura_reader_prefs';
const READ_CHAPTERS_KEY = 'kagura_read_chapters';
const SHELVES_KEY = 'kagura_library_shelves';
const MAX_CHAPTERS_PER_MANGA = 500;
const MAX_MANGA_TRACKED = 300;

interface PersistedReaderPrefs {
  mode: ReadingMode;
  width: PageWidth;
  fitMode: FitMode;
  zoom: number;
  autoScrollEnabled: boolean;
  autoScrollSpeed: AutoScrollSpeed;
}

const DEFAULT_PREFS: PersistedReaderPrefs = {
  mode: 'strip',
  width: 'standard',
  fitMode: 'height',
  zoom: 1,
  autoScrollEnabled: true,
  autoScrollSpeed: 2,
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function loadPrefs(): PersistedReaderPrefs {
  const raw = readJson<Record<string, unknown>>(READER_PREFS_KEY, {});
  const mode: ReadingMode =
    raw.mode === 'swipe_rtl'
      ? 'swipe_rtl'
      : raw.mode === 'swipe_ltr' || raw.mode === 'single'
        ? 'swipe_ltr'
        : DEFAULT_PREFS.mode;
  const width: PageWidth =
    raw.width === 'compact' || raw.width === 'wide' || raw.width === 'full'
      ? raw.width
      : DEFAULT_PREFS.width;
  const fitMode: FitMode = raw.fitMode === 'width' ? 'width' : DEFAULT_PREFS.fitMode;
  const zoom =
    typeof raw.zoom === 'number' && Number.isFinite(raw.zoom)
      ? Math.min(2, Math.max(0.75, Math.round(raw.zoom * 100) / 100))
      : DEFAULT_PREFS.zoom;
  const autoScrollEnabled =
    typeof raw.autoScrollEnabled === 'boolean'
      ? raw.autoScrollEnabled
      : DEFAULT_PREFS.autoScrollEnabled;
  const rawSpeed = Number(raw.autoScrollSpeed);
  const autoScrollSpeed: AutoScrollSpeed =
    rawSpeed >= 1 && rawSpeed <= 5 && Number.isInteger(rawSpeed)
      ? (rawSpeed as AutoScrollSpeed)
      : DEFAULT_PREFS.autoScrollSpeed;
  return { mode, width, fitMode, zoom, autoScrollEnabled, autoScrollSpeed };
}

interface ReaderPrefsState extends PersistedReaderPrefs {
  readChapters: Record<string, string[]>;
  shelves: Record<string, ReadingShelf>;
  setMode: (mode: ReadingMode) => void;
  setWidth: (width: PageWidth) => void;
  setFitMode: (fitMode: FitMode) => void;
  setZoom: (zoom: number) => void;
  resetZoom: () => void;
  setAutoScrollEnabled: (enabled: boolean) => void;
  setAutoScrollSpeed: (speed: AutoScrollSpeed) => void;
  markChapterRead: (mangaId: string, chapterId: string) => void;
  toggleChapterRead: (mangaId: string, chapterId: string) => void;
  isChapterRead: (mangaId: string, chapterId: string) => boolean;
  setShelf: (mangaId: string, shelf: ReadingShelf) => void;
  getShelf: (mangaId: string) => ReadingShelf;
  importLibraryPrefs: (payload: {
    shelves?: Record<string, unknown>;
    readChapters?: Record<string, unknown>;
  }) => void;
}

const initialPrefs = loadPrefs();

function persistPrefs(state: PersistedReaderPrefs) {
  writeJson<PersistedReaderPrefs>(READER_PREFS_KEY, {
    mode: state.mode,
    width: state.width,
    fitMode: state.fitMode,
    zoom: state.zoom,
    autoScrollEnabled: state.autoScrollEnabled,
    autoScrollSpeed: state.autoScrollSpeed,
  });
}

const useReaderPrefs = create<ReaderPrefsState>((set, get) => ({
  ...initialPrefs,
  readChapters: readJson<Record<string, string[]>>(READ_CHAPTERS_KEY, {}),
  shelves: readJson<Record<string, ReadingShelf>>(SHELVES_KEY, {}),

  setMode: (mode) => {
    set({ mode });
    persistPrefs(get());
  },

  setWidth: (width) => {
    set({ width });
    persistPrefs(get());
  },

  setFitMode: (fitMode) => {
    set({ fitMode });
    persistPrefs(get());
  },

  setZoom: (zoom) => {
    const clamped = Math.min(2, Math.max(0.75, Math.round(zoom * 100) / 100));
    set({ zoom: clamped });
    persistPrefs(get());
  },

  resetZoom: () => {
    set({ zoom: 1 });
    persistPrefs(get());
  },

  setAutoScrollEnabled: (autoScrollEnabled) => {
    set({ autoScrollEnabled });
    persistPrefs(get());
  },

  setAutoScrollSpeed: (autoScrollSpeed) => {
    set({ autoScrollSpeed });
    persistPrefs(get());
  },

  markChapterRead: (mangaId, chapterId) => {
    if (!mangaId || !chapterId) return;
    set((state) => {
      const existing = state.readChapters[mangaId] || [];
      if (existing.includes(chapterId)) return state;
      const nextList = [chapterId, ...existing].slice(0, MAX_CHAPTERS_PER_MANGA);
      const nextMap: Record<string, string[]> = {
        ...state.readChapters,
        [mangaId]: nextList,
      };
      const keys = Object.keys(nextMap);
      if (keys.length > MAX_MANGA_TRACKED) {
        delete nextMap[keys[0]];
      }
      writeJson(READ_CHAPTERS_KEY, nextMap);
      return { readChapters: nextMap };
    });
  },

  toggleChapterRead: (mangaId, chapterId) => {
    if (!mangaId || !chapterId) return;
    set((state) => {
      const existing = state.readChapters[mangaId] || [];
      const has = existing.includes(chapterId);
      const nextList = has
        ? existing.filter((id) => id !== chapterId)
        : [chapterId, ...existing].slice(0, MAX_CHAPTERS_PER_MANGA);
      const nextMap: Record<string, string[]> = {
        ...state.readChapters,
        [mangaId]: nextList,
      };
      writeJson(READ_CHAPTERS_KEY, nextMap);
      return { readChapters: nextMap };
    });
  },

  isChapterRead: (mangaId, chapterId) => {
    if (!mangaId || !chapterId) return false;
    return (get().readChapters[mangaId] || []).includes(chapterId);
  },

  setShelf: (mangaId, shelf) => {
    if (!mangaId) return;
    set((state) => {
      const nextShelves: Record<string, ReadingShelf> = {
        ...state.shelves,
        [mangaId]: shelf,
      };
      writeJson(SHELVES_KEY, nextShelves);
      return { shelves: nextShelves };
    });
  },

  getShelf: (mangaId) => {
    return get().shelves[mangaId] || 'reading';
  },

  importLibraryPrefs: (payload) => {
    set((state) => {
      const nextShelves: Record<string, ReadingShelf> = { ...state.shelves };
      if (payload.shelves && typeof payload.shelves === 'object') {
        for (const [mangaId, rawShelf] of Object.entries(payload.shelves).slice(0, 500)) {
          if (!mangaId || mangaId.length > 180) continue;
          if (
            rawShelf === 'reading' ||
            rawShelf === 'plan_to_read' ||
            rawShelf === 'completed' ||
            rawShelf === 'dropped'
          ) {
            nextShelves[mangaId] = rawShelf;
          }
        }
      }

      const nextReadChapters: Record<string, string[]> = { ...state.readChapters };
      if (payload.readChapters && typeof payload.readChapters === 'object') {
        for (const [mangaId, rawList] of Object.entries(payload.readChapters).slice(0, MAX_MANGA_TRACKED)) {
          if (!mangaId || mangaId.length > 180 || !Array.isArray(rawList)) continue;
          const cleanIncoming = rawList
            .filter((ch): ch is string => typeof ch === 'string' && ch.length > 0 && ch.length <= 180);
          const merged = Array.from(new Set([...(nextReadChapters[mangaId] || []), ...cleanIncoming])).slice(
            0,
            MAX_CHAPTERS_PER_MANGA
          );
          if (merged.length > 0) {
            nextReadChapters[mangaId] = merged;
          }
        }
      }

      writeJson(SHELVES_KEY, nextShelves);
      writeJson(READ_CHAPTERS_KEY, nextReadChapters);
      return { shelves: nextShelves, readChapters: nextReadChapters };
    });
  },
}));

export default useReaderPrefs;
