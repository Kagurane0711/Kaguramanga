import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Search, UserRound, X } from 'lucide-react';
import { useClickOutsideOrEscape } from '../hooks/useClickOutsideOrEscape.ts';
import { readStorageJson, writeStorageJson } from '../lib/storage.ts';
import { mangaApi } from '../services/api.ts';
import type { AuthorSearchItem, MangaListItem } from '../types/manga.ts';

const RECENT_SEARCHES_KEY = 'kagura_recent_searches';
const MAX_RECENT_SEARCHES = 6;
const MAX_SUGGESTIONS = 5;
const MAX_AUTHOR_SUGGESTIONS = 3;

function loadRecentSearches(): string[] {
  const parsed = readStorageJson<unknown>(RECENT_SEARCHES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .slice(0, MAX_RECENT_SEARCHES);
}

function saveRecentSearches(items: string[]) {
  writeStorageJson(RECENT_SEARCHES_KEY, items);
}

interface SearchBarProps {
  initialQuery?: string;
  placeholder?: string;
  searchMode?: 'manga' | 'author';
  onSubmitQuery?: (query: string) => void;
}

export default function SearchBar({
  initialQuery = '',
  placeholder,
  searchMode = 'manga',
  onSubmitQuery,
}: SearchBarProps) {
  const [term, setTerm] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<MangaListItem[]>([]);
  const [authorSuggestions, setAuthorSuggestions] = useState<AuthorSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [recents, setRecents] = useState<string[]>(() => loadRecentSearches());
  const containerRef = useRef<HTMLDivElement>(null);
  const requestSeqRef = useRef(0);
  const navigate = useNavigate();

  const resolvedPlaceholder =
    placeholder ||
    (searchMode === 'author' ? 'Search author or artist name...' : 'Search manga titles...');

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
      setAuthorSuggestions([]);
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      if (searchMode === 'author') {
        mangaApi
          .searchAuthors(clean, 1, 6)
          .then(({ data }) => {
            if (requestSeqRef.current !== seq) return;
            setSuggestions([]);
            setAuthorSuggestions(Array.isArray(data.authors) ? data.authors.slice(0, 6) : []);
          })
          .catch(() => {
            if (requestSeqRef.current === seq) setAuthorSuggestions([]);
          })
          .finally(() => {
            if (requestSeqRef.current === seq) setLoading(false);
          });
        return;
      }

      const mangaReq = mangaApi
        .search(clean, 1)
        .then(({ data }) => (Array.isArray(data.mangaList) ? data.mangaList.slice(0, MAX_SUGGESTIONS) : []))
        .catch(() => [] as MangaListItem[]);

      const authorReq = mangaApi
        .searchAuthors(clean, 1, MAX_AUTHOR_SUGGESTIONS)
        .then(({ data }) =>
          Array.isArray(data.authors) ? data.authors.slice(0, MAX_AUTHOR_SUGGESTIONS) : []
        )
        .catch(() => [] as AuthorSearchItem[]);

      void Promise.all([mangaReq, authorReq])
        .then(([mangaHits, authorHits]) => {
          if (requestSeqRef.current !== seq) return;
          setSuggestions(mangaHits);
          setAuthorSuggestions(authorHits);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) setLoading(false);
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [term, open, searchMode]);

  const submitQuery = (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) return;
    recordRecent(clean);
    setTerm(clean);
    setOpen(false);
    if (onSubmitQuery) {
      onSubmitQuery(clean);
      return;
    }
    navigate(
      searchMode === 'author'
        ? `/search/${encodeURIComponent(clean)}?type=author`
        : `/search/${encodeURIComponent(clean)}`
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(term);
  };

  const trimmed = term.trim();
  const showSuggestions = open && trimmed.length >= 2;
  const showRecents = open && trimmed.length < 2 && recents.length > 0;
  const hasAnySuggestions = suggestions.length > 0 || authorSuggestions.length > 0;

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
            placeholder={resolvedPlaceholder}
            aria-label={searchMode === 'author' ? 'Search author or artist name' : 'Search manga titles'}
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
            <div>
              {loading && !hasAnySuggestions ? (
                <p className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                  Searching...
                </p>
              ) : !hasAnySuggestions ? (
                <p className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                  No quick matches for &ldquo;{trimmed}&rdquo;. Press Enter for full search.
                </p>
              ) : (
                <>
                  {authorSuggestions.length > 0 && (
                    <div className="p-1.5 border-b border-zinc-100 dark:border-zinc-800/80 amoled:border-zinc-900">
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        Authors / Artists
                      </p>
                      {authorSuggestions.map((author) => (
                        <button
                          key={author.id}
                          type="button"
                          role="option"
                          onClick={() => {
                            recordRecent(trimmed);
                            setOpen(false);
                            navigate(
                              `/author/${encodeURIComponent(author.name)}?id=${encodeURIComponent(author.id)}`
                            );
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60 amoled:hover:bg-zinc-900 transition-colors cursor-pointer"
                        >
                          <span className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                            <UserRound className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                          </span>
                          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate flex-1 min-w-0">
                            {author.name}
                          </span>
                          {typeof author.worksCount === 'number' && author.worksCount > 0 && (
                            <span className="text-[11px] font-mono-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                              {`${author.worksCount} ${author.worksCount === 1 ? 'work' : 'works'}`}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {suggestions.length > 0 && (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 amoled:divide-zinc-900">
                      {searchMode === 'manga' && authorSuggestions.length > 0 && (
                        <p className="px-3.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                          Manga
                        </p>
                      )}
                      {suggestions.map((item) => (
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
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => submitQuery(trimmed)}
                    className="w-full px-3 py-2 text-center text-xs font-semibold text-rose-600 dark:text-rose-400 border-t border-zinc-100 dark:border-zinc-800/80 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 amoled:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    {searchMode === 'author'
                      ? `View all authors matching “${trimmed}”`
                      : `View all results for “${trimmed}”`}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
