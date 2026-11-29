"use client";
/**
 * React side of the data layer (src/lib/api.ts).
 *
 * useQuery(key, load) gives { data, loading, refreshing, error, retry }:
 * - loading: nothing to show yet (first answer on its way)
 * - refreshing: the question changed; the last answer stays in `data` until the new one arrives
 * - an answer that arrives after the question changed again is dropped
 * - an answer already in memory is returned in the same render, with no request and no loading state
 */
import { useEffect, useState } from "react";
import { peek, remember } from "@/lib/api";

export interface Query<T> {
  data: T | undefined;
  /** true only while there is nothing to show */
  loading: boolean;
  /** true while older data is on screen and the answer to the new question is on its way */
  refreshing: boolean;
  error: Error | null;
  /** ask again after an error */
  retry: () => void;
}

export interface QueryOptions<T> {
  /** wait this long before asking when older data is on screen, so quick changes ask once (ms) */
  debounce?: number;
  /** wait `debounce` also for the first question, with nothing on screen yet (for questions asked while the view moves) */
  debounceFirst?: boolean;
  /** an answer worked out without a request, for example from other answers already in memory */
  peek?: () => T | undefined;
}

export function useQuery<T>(key: string | null, load: () => Promise<T>, opts: QueryOptions<T> = {}): Query<T> {
  const [shown, setShown] = useState<{ key: string; data: T } | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: Error } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hit = key == null ? undefined : (opts.peek?.() ?? peek<T>(key));
  // an answer that is already in memory is shown at once, and becomes the "last answer" for later changes
  if (key != null && hit !== undefined && (shown?.key !== key || shown.data !== hit)) setShown({ key, data: hit });

  const stale = shown != null;
  const wait = stale || opts.debounceFirst ? (opts.debounce ?? 0) : 0;
  const has = hit !== undefined;
  useEffect(() => {
    if (key == null || has) return;
    let live = true;
    const timer = setTimeout(() => {
      remember(key, load).then(
        (data) => {
          if (live) setShown({ key, data });
        },
        (error: unknown) => {
          if (live) setFailed({ key, error: error instanceof Error ? error : new Error(String(error)) });
        },
      );
    }, wait);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // load is a new function every render; the key says what it asks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, has, attempt, wait]);

  const error = failed && failed.key === key && !has ? failed.error : null;
  const current = has ? hit : shown?.key === key ? shown.data : undefined;
  const data = current ?? (key == null ? undefined : shown?.data);
  return {
    data,
    loading: key != null && data === undefined && !error,
    refreshing: key != null && current === undefined && data !== undefined && !error,
    error,
    retry: () => {
      setFailed(null);
      setAttempt((n) => n + 1);
    },
  };
}

/** true once `ms` have passed while `on` stays true; used so that a fast load never flashes a skeleton */
export function useShowAfter(on: boolean, ms = 150): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setReady(true), ms);
    return () => {
      clearTimeout(t);
      setReady(false);
    };
  }, [on, ms]);
  return on && ready;
}
