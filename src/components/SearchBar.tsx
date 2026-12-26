import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Search, X } from 'lucide-react';
import { useClickOutsideOrEscape } from '../hooks/useClickOutsideOrEscape.ts';
import { mangaApi } from '../services/api.ts';
import type { MangaListItem } from '../types/manga.ts';

const RECENT_SEARCHES_KEY = 'kagura_recent_searches';
const MAX_RECENT_SEARCHES = 6;
const MAX_SUGGESTIONS = 5;

function loadRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearches(items: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

interface SearchBarProps {
  initialQuery?: string;
  placeholder?: string;
}

export default function SearchBar({
  initialQuery = '',
  placeholder = 'Search manga titles...',
}: SearchBarProps) {
  const [term, setTerm] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<MangaListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [recents, setRecents] = useState<string[]>(() => loadRecentSearches());
  const containerRef = useRef<HTMLDivElement>(null);
  const requestSeqRef = useRef(0);
  const navigate = useNavigate();

  useEffect(() => {
    setTerm(initialQuery);
  }, [initialQuery]);

  useClickOutsideOrEscape({
    containerRef,
    active: open,
    onClose: () => setOpen(false),
  });

  const recordRecent = (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    setRecents((prev) => {
      const next = [clean, ...prev.filter((q) => q.toLowerCase() !== lower)].slice(
        0,
        MAX_RECENT_SEARCHES
      );
      saveRecentSearches(next);
      return next;
    });
  };

  const removeRecent = (target: string) => {
    setRecents((prev) => {
      const next = prev.filter((q) => q !== target);
      saveRecentSearches(next);
      return next;
    });
  };

  const clearRecents = () => {
    setRecents([]);
    saveRecentSearches([]);
  };

  // Debounced live autocomplete for queries >= 2 characters
  useEffect(() => {
    const clean = term.trim();
    if (!open || clean.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      mangaApi
        .search(clean, 1)
        .then(({ data }) => {
          if (requestSeqRef.current !== seq) return;
          setSuggestions(Array.isArray(data.mangaList) ? data.mangaList.slice(0, MAX_SUGGESTIONS) : []);
        })
        .catch(() => {
          if (requestSeqRef.current === seq) setSuggestions([]);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) setLoading(false);
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [term, open]);

  const submitQuery = (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) return;
    recordRecent(clean);
    setTerm(clean);
    setOpen(false);
    navigate(`/search/${encodeURIComponent(clean)}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(term);
  };

  const trimmed = term.trim();
  const showSuggestions = open && trimmed.length >= 2;
  const showRecents = open && trimmed.length < 2 && recents.length > 0;

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="w-full" role="search">
        <div className="flex items-center gap-2 bg-white dark:bg-[#111114] amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg p-1 pl-3 focus-within:border-zinc-950 dark:focus-within:border-zinc-400 focus-within:ring-1 focus-within:ring-zinc-950 dark:focus-within:ring-zinc-400 transition-shadow">
          <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={term}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setTerm(e.target.value);
              if (!open) setOpen(true);
            }}
            placeholder={placeholder}
            aria-label="Search manga titles"
            aria-expanded={showSuggestions || showRecents}
            autoComplete="off"
            className="flex-1 h-8 text-sm text-zinc-950 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 bg-transparent focus:outline-none min-w-0"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center h-8 px-3.5 text-xs font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search
          </button>
        </div>
      </form>

      {(showSuggestions || showRecents) && (
        <div
          role="listbox"
          aria-label={showSuggestions ? 'Search suggestions' : 'Recent searches'}
          className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 shadow-xl overflow-hidden z-40"
        >
          {showRecents && (
            <div className="p-2 space-y-1">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Recent Searches
                </span>
                <button
                  type="button"
                  onClick={clearRecents}
                  className="text-[11px] font-medium text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </div>
              {recents.map((q) => (
                <div
                  key={q}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800/70 amoled:hover:bg-zinc-900 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => submitQuery(q)}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{q}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRecent(q)}
                    aria-label={`Remove recent search ${q}`}
                    className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {showSuggestions && (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 amoled:divide-zinc-900">
              {loading && suggestions.length === 0 ? (
                <p className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                  Searching...
                </p>
              ) : suggestions.length === 0 ? (
                <p className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                  No quick matches for &ldquo;{trimmed}&rdquo;. Press Enter for full search.
                </p>
              ) : (
                suggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    onClick={() => {
                      recordRecent(trimmed);
                      setOpen(false);
                      navigate(`/manga/${encodeURIComponent(item.id)}`);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60 amoled:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-12 rounded-md overflow-hidden bg-zinc-100 dark:bg-zinc-900 shrink-0">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-zinc-200 dark:bg-zinc-800">
                          <BookOpen className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.chapter || 'Latest'}
                      </p>
                    </div>
                  </button>
                ))
              )}

              {suggestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => submitQuery(trimmed)}
                  className="w-full px-3 py-2 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 amoled:hover:bg-zinc-900 transition-colors cursor-pointer"
                >
                  View all results for &ldquo;{trimmed}&rdquo;
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
