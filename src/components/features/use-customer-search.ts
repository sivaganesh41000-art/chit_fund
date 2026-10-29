"use client";

import { useEffect, useRef, useState } from "react";
import type { SearchFilter, SearchPage } from "@/lib/services/search";

const DEBOUNCE_MS = 300;

export function searchParamsFor(q: string, filter: SearchFilter, offset = 0) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (filter !== "all") params.set("filter", filter);
  if (offset) params.set("offset", String(offset));
  return params;
}

/**
 * Live customer search against /api/search: debounced, a newer keystroke cancels the
 * request in flight, and `shownQuery` says which text the results on screen belong to.
 * The first render uses the server-provided `initial` page (no request).
 */
export function useCustomerSearch({
  query,
  filter,
  initial,
  initialQuery,
  onResults,
}: {
  query: string;
  filter: SearchFilter;
  initial: SearchPage;
  initialQuery: string;
  /** Called after fresh results arrive (e.g. to sync the address bar). */
  onResults?: (query: string, filter: SearchFilter) => void;
}) {
  const [page, setPage] = useState(initial);
  const [shownQuery, setShownQuery] = useState(initialQuery.trim());
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const firstRun = useRef(true);
  const onResultsRef = useRef(onResults);
  useEffect(() => {
    onResultsRef.current = onResults;
  });

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetch(`/api/search?${searchParamsFor(query, filter)}`, { signal: controller.signal });
        if (res.status === 401) {
          window.location.href = "/api/auth/clear";
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        setPage(await res.json());
        setShownQuery(query.trim());
        onResultsRef.current?.(query, filter);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, filter, attempt]);

  // The server re-sent its list (e.g. after a payment was recorded): take it if it matches
  // what's on screen, otherwise re-run the current search so amounts stay current.
  const lastInitial = useRef(initial);
  useEffect(() => {
    if (initial === lastInitial.current) return;
    lastInitial.current = initial;
    if (query.trim() === initialQuery.trim()) {
      setPage(initial);
      setShownQuery(initialQuery.trim());
    } else {
      setAttempt((a) => a + 1);
    }
  }, [initial, initialQuery, query]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/search?${searchParamsFor(shownQuery, filter, page.results.length)}`);
      if (!res.ok) throw new Error(String(res.status));
      const next: SearchPage = await res.json();
      setPage((p) => ({ ...next, results: [...p.results, ...next.results] }));
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return { page, shownQuery, loading, loadingMore, error, retry: () => setAttempt((a) => a + 1), loadMore };
}
