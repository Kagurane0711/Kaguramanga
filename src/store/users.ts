import { create } from 'zustand';
import { sanitizeBlueprintImage, sanitizeBlueprintText } from './firebaseHelpers.ts';
import type { MangaBookmark, ReadingHistoryItem, User } from '../types/manga.ts';

const GUEST_BOOKMARKS_KEY = 'polin_guest_bookmarks';
const GUEST_HISTORY_KEY = 'polin_guest_history';
const AUTH_HINT_KEY = 'kagura_has_auth_session';
const REDIRECT_PENDING_KEY = 'kagura_auth_redirect_pending';
const LEGACY_TOKEN_KEYS = [
  'mangaAccessToken',
  'mangaRefreshToken',
  'mangaExpireTime',
  'mangaTokenTimestamp',
] as const;

function purgeLegacyLocalTokens() {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_TOKEN_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

purgeLegacyLocalTokens();

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

function setAuthHint(hasSession: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (hasSession) {
      window.localStorage.setItem(AUTH_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(AUTH_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function hasImmediateAuthSignal(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(AUTH_HINT_KEY) === '1') return true;
    if (window.sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1') return true;
    if (window.location.pathname === '/library' || window.location.pathname === '/login') {
      return true;
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

function clearAllLocalLibraryData() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_BOOKMARKS_KEY);
    window.localStorage.removeItem(GUEST_HISTORY_KEY);
    window.localStorage.removeItem(AUTH_HINT_KEY);
    window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    for (const key of LEGACY_TOKEN_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

type FirebaseSyncModule = typeof import('./firebaseSync.ts');
let firebaseSyncPromise: Promise<FirebaseSyncModule> | null = null;
let firebaseSyncModule: FirebaseSyncModule | null = null;
let authBootScheduled = false;

function loadFirebaseSync(): Promise<FirebaseSyncModule> {
  if (firebaseSyncModule) return Promise.resolve(firebaseSyncModule);
  if (!firebaseSyncPromise) {
    firebaseSyncPromise = import('./firebaseSync.ts').then((mod) => {
      firebaseSyncModule = mod;
      try {
        window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
      } catch {
        // Ignore storage errors
      }
      return mod;
    });
  }
  return firebaseSyncPromise;
}

interface UsersState {
  authReady: boolean;
  user: User | null;
  bookmarks: MangaBookmark[];
  history: ReadingHistoryItem[];
  loggedIn: boolean;
  initAuth: () => void;
  ensureAuthLoaded: () => Promise<FirebaseSyncModule>;
  signInWithGoogle: () => Promise<User>;
  signInWithGoogleRedirect: () => Promise<void>;
  toggleBookmark: (item: {
    manga_id: string;
    title: string;
    image: string;
    latest_chapter?: string;
  }) => Promise<boolean>;
  recordProgress: (item: {
    manga_id: string;
    manga_title: string;
    manga_image: string;
    chapter_id: string;
    chapter_name: string;
    page_index: number;
  }) => Promise<void>;
  importGuestLibrary: (payload: {
    bookmarks?: unknown[];
    history?: unknown[];
  }) => { bookmarksAdded: number; historyAdded: number; skippedRemote: boolean };
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const useUsers = create<UsersState>((set, get) => {
  const startAuthSync = async (): Promise<FirebaseSyncModule> => {
    const sync = await loadFirebaseSync();
    sync.startFirebaseAuth({
      onSignedOut: () => {
        setAuthHint(false);
        set({
          authReady: true,
          user: null,
          loggedIn: false,
          bookmarks: readLocalJson<MangaBookmark[]>(GUEST_BOOKMARKS_KEY, []),
          history: readLocalJson<ReadingHistoryItem[]>(GUEST_HISTORY_KEY, []),
        });
      },
      onSignedIn: (mappedUser) => {
        setAuthHint(true);
        set({
          authReady: true,
          user: mappedUser,
          loggedIn: true,
        });
      },
      onBookmarks: (items) => set({ bookmarks: items }),
      onHistory: (items) => set({ history: items }),
      onAccountDeleted: () => {
        clearAllLocalLibraryData();
        set({
          authReady: true,
          user: null,
          loggedIn: false,
          bookmarks: [],
          history: [],
        });
      },
    });
    return sync;
  };

  return {
    authReady: false,
    user: null,
    bookmarks: readLocalJson<MangaBookmark[]>(GUEST_BOOKMARKS_KEY, []),
    history: readLocalJson<ReadingHistoryItem[]>(GUEST_HISTORY_KEY, []),
    loggedIn: false,

    ensureAuthLoaded: () => startAuthSync(),

    initAuth: () => {
      if (authBootScheduled) return;
      authBootScheduled = true;

      if (hasImmediateAuthSignal()) {
        void startAuthSync();
        return;
      }

      // Defer loading Firebase SDK until browser is idle so initial catalog render is unblocked
      if (typeof window !== 'undefined') {
        const win = window as Window & {
          requestIdleCallback?: (cb: IdleRequestCallback, opts?: IdleRequestOptions) => number;
        };
        if (typeof win.requestIdleCallback === 'function') {
          win.requestIdleCallback(
            () => {
              void startAuthSync();
            },
            { timeout: 3000 }
          );
        } else {
          win.setTimeout(() => {
            void startAuthSync();
          }, 1500);
        }
      }
    },

    signInWithGoogle: async () => {
      const sync = await startAuthSync();
      const mapped = await sync.signInWithGooglePopup();
      setAuthHint(true);
      set({ user: mapped, loggedIn: true, authReady: true });
      return mapped;
    },

    signInWithGoogleRedirect: async () => {
      try {
        window.sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      const sync = await startAuthSync();
      await sync.signInWithGoogleRedirectFlow();
    },

    toggleBookmark: async (item) => {
      const isSaved = get().bookmarks.some((b) => b.manga_id === item.manga_id);
      const sync = firebaseSyncModule;
      const fbUser = sync?.getVerifiedFirebaseUser() || null;

      if (!fbUser || !sync) {
        const current = readLocalJson<MangaBookmark[]>(GUEST_BOOKMARKS_KEY, []);
        const next = isSaved
          ? current.filter((b) => b.manga_id !== item.manga_id)
          : [
              {
                manga_id: item.manga_id,
                title: sanitizeBlueprintText(item.title, 240, 'Untitled'),
                image: sanitizeBlueprintImage(item.image, 1024),
                latest_chapter: sanitizeBlueprintText(item.latest_chapter, 120, ''),
                created_at: new Date().toISOString(),
              },
              ...current,
            ];
        writeLocalJson(GUEST_BOOKMARKS_KEY, next);
        set({ bookmarks: next });
        return !isSaved;
      }

      return sync.toggleBookmarkRemote(fbUser, item, isSaved);
    },

    recordProgress: async (item) => {
      const entry: ReadingHistoryItem = {
        ...item,
        manga_title: sanitizeBlueprintText(item.manga_title, 240, 'Untitled'),
        manga_image: sanitizeBlueprintImage(item.manga_image, 1024),
        chapter_id: sanitizeBlueprintText(item.chapter_id, 180, 'chapter'),
        chapter_name: sanitizeBlueprintText(item.chapter_name, 160, 'Chapter'),
        page_index: Number.isFinite(item.page_index)
          ? Math.max(0, Math.min(10000, Math.floor(item.page_index)))
          : 0,
        updated_at: new Date().toISOString(),
      };

      const sync = firebaseSyncModule;
      const fbUser = sync?.getVerifiedFirebaseUser() || null;
      if (!fbUser || !sync) {
        const currentGuest = readLocalJson<ReadingHistoryItem[]>(GUEST_HISTORY_KEY, []);
        const nextGuest = [
          entry,
          ...currentGuest.filter((h) => h.manga_id !== item.manga_id),
        ].slice(0, 30);
        writeLocalJson(GUEST_HISTORY_KEY, nextGuest);
        set({ history: nextGuest });
        return;
      }

      return sync.recordProgressRemote(fbUser, entry);
    },

    importGuestLibrary: (payload) => {
      const sync = firebaseSyncModule;
      const fbUser = sync?.getVerifiedFirebaseUser() || null;
      if (fbUser && sync) {
        return { bookmarksAdded: 0, historyAdded: 0, skippedRemote: true };
      }

      const str = (v: unknown) => (typeof v === 'string' ? v : '');
      const currentBookmarks = readLocalJson<MangaBookmark[]>(GUEST_BOOKMARKS_KEY, []);
      const existingBmIds = new Set(currentBookmarks.map((b) => b.manga_id));
      const addedBookmarks: MangaBookmark[] = [];
      if (Array.isArray(payload.bookmarks)) {
        for (const raw of payload.bookmarks.slice(0, 500)) {
          if (!raw || typeof raw !== 'object') continue;
          const obj = raw as Record<string, unknown>;
          const mangaId = sanitizeBlueprintText(str(obj.manga_id), 180, '');
          if (!mangaId || existingBmIds.has(mangaId)) continue;
          existingBmIds.add(mangaId);
          addedBookmarks.push({
            manga_id: mangaId,
            title: sanitizeBlueprintText(str(obj.title), 240, 'Untitled'),
            image: sanitizeBlueprintImage(str(obj.image), 1024),
            latest_chapter: sanitizeBlueprintText(str(obj.latest_chapter), 120, ''),
            created_at:
              typeof obj.created_at === 'string' && obj.created_at.length <= 64
                ? obj.created_at
                : new Date().toISOString(),
          });
        }
      }

      const currentHistory = readLocalJson<ReadingHistoryItem[]>(GUEST_HISTORY_KEY, []);
      const existingHistIds = new Set(currentHistory.map((h) => h.manga_id));
      const addedHistory: ReadingHistoryItem[] = [];
      if (Array.isArray(payload.history)) {
        for (const raw of payload.history.slice(0, 50)) {
          if (!raw || typeof raw !== 'object') continue;
          const obj = raw as Record<string, unknown>;
          const mangaId = sanitizeBlueprintText(str(obj.manga_id), 180, '');
          if (!mangaId || existingHistIds.has(mangaId)) continue;
          existingHistIds.add(mangaId);
          const rawPage = Number(obj.page_index);
          addedHistory.push({
            manga_id: mangaId,
            manga_title: sanitizeBlueprintText(str(obj.manga_title), 240, 'Untitled'),
            manga_image: sanitizeBlueprintImage(str(obj.manga_image), 1024),
            chapter_id: sanitizeBlueprintText(str(obj.chapter_id), 180, 'chapter'),
            chapter_name: sanitizeBlueprintText(str(obj.chapter_name), 160, 'Chapter'),
            page_index: Number.isFinite(rawPage)
              ? Math.max(0, Math.min(10000, Math.floor(rawPage)))
              : 0,
            updated_at:
              typeof obj.updated_at === 'string' && obj.updated_at.length <= 64
                ? obj.updated_at
                : new Date().toISOString(),
          });
        }
      }

      if (addedBookmarks.length > 0) {
        const nextBookmarks = [...currentBookmarks, ...addedBookmarks];
        writeLocalJson(GUEST_BOOKMARKS_KEY, nextBookmarks);
        set({ bookmarks: nextBookmarks });
      }
      if (addedHistory.length > 0) {
        const nextHistory = [...currentHistory, ...addedHistory].slice(0, 30);
        writeLocalJson(GUEST_HISTORY_KEY, nextHistory);
        set({ history: nextHistory });
      }
      return {
        bookmarksAdded: addedBookmarks.length,
        historyAdded: addedHistory.length,
        skippedRemote: false,
      };
    },

    signOut: async () => {
      const sync = await startAuthSync();
      await sync.signOutRemote();
      setAuthHint(false);
      set({
        user: null,
        loggedIn: false,
        bookmarks: readLocalJson<MangaBookmark[]>(GUEST_BOOKMARKS_KEY, []),
        history: readLocalJson<ReadingHistoryItem[]>(GUEST_HISTORY_KEY, []),
      });
    },

    deleteAccount: async () => {
      const sync = await startAuthSync();
      await sync.deleteAccountRemote(() => {
        clearAllLocalLibraryData();
        set({
          authReady: true,
          user: null,
          loggedIn: false,
          bookmarks: [],
          history: [],
        });
      });
    },
  };
});

export default useUsers;
