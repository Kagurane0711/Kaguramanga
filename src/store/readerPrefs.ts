import { create } from 'zustand';

export type ReadingMode = 'strip' | 'single';
export type PageWidth = 'compact' | 'standard' | 'wide' | 'full';
export type FitMode = 'height' | 'width';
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
}

const DEFAULT_PREFS: PersistedReaderPrefs = {
  mode: 'strip',
  width: 'standard',
  fitMode: 'height',
  zoom: 1,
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
  const raw = readJson<Partial<PersistedReaderPrefs>>(READER_PREFS_KEY, {});
  const mode: ReadingMode = raw.mode === 'single' ? 'single' : 'strip';
  const width: PageWidth =
    raw.width === 'compact' || raw.width === 'wide' || raw.width === 'full'
      ? raw.width
      : 'standard';
  const fitMode: FitMode = raw.fitMode === 'width' ? 'width' : 'height';
  const zoom =
    typeof raw.zoom === 'number' && Number.isFinite(raw.zoom)
      ? Math.min(2, Math.max(0.75, Math.round(raw.zoom * 100) / 100))
      : 1;
  return { mode, width, fitMode, zoom };
}

interface ReaderPrefsState extends PersistedReaderPrefs {
  readChapters: Record<string, string[]>;
  shelves: Record<string, ReadingShelf>;
  setMode: (mode: ReadingMode) => void;
  setWidth: (width: PageWidth) => void;
  setFitMode: (fitMode: FitMode) => void;
  setZoom: (zoom: number) => void;
  resetZoom: () => void;
  markChapterRead: (mangaId: string, chapterId: string) => void;
  toggleChapterRead: (mangaId: string, chapterId: string) => void;
  isChapterRead: (mangaId: string, chapterId: string) => boolean;
  setShelf: (mangaId: string, shelf: ReadingShelf) => void;
  getShelf: (mangaId: string) => ReadingShelf;
}

const initialPrefs = loadPrefs();

function persistPrefs(state: PersistedReaderPrefs) {
  writeJson<PersistedReaderPrefs>(READER_PREFS_KEY, {
    mode: state.mode,
    width: state.width,
    fitMode: state.fitMode,
    zoom: state.zoom,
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
}));

export default useReaderPrefs;
