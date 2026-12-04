import { useCallback, useEffect, useRef, useState } from "react";
import { isoToday, longDate } from "../lib/date";
import { supabase } from "../lib/supabase";
import type { JournalEntry } from "../types";

const pageSize = 30;

type ArchiveCursor = Pick<JournalEntry, "entry_date" | "entry_index">;

type ArchivePage = {
  key: string;
  rows: JournalEntry[];
  nextCursor: ArchiveCursor | null;
  loading: boolean;
  error: boolean;
};

function quoteFilterValue(value: string) {
  return `"${value.replace(/[\\"]/g, "\\$&")}"`;
}

function exactSearchDate(value: string) {
  if (!/\b\d{4}\b/.test(value)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const iso = isoToday(date);
  const formats = [
    iso,
    longDate(date),
    new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date),
    new Intl.DateTimeFormat(undefined, { month: "numeric", day: "numeric", year: "numeric" }).format(date),
  ];
  return formats.some((formatted) => formatted.toLowerCase() === value.toLowerCase()) ? iso : null;
}

function searchFilters(value: string) {
  // Escape the literal for PostgreSQL's pattern and then for PostgREST's filter grammar.
  const pattern = quoteFilterValue(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const theme = quoteFilterValue(`{${quoteFilterValue(value)}}`);
  const filters = ["content", "summary", "mood"].map((column) => `${column}.imatch.${pattern}`);
  filters.push(`themes.cs.${theme}`);
  const date = exactSearchDate(value);
  if (date) filters.push(`entry_date.eq.${date}`);
  return filters.join(",");
}

export function useJournalArchive({
  userId,
  enabled,
  search,
  startDate,
  today,
}: {
  userId: string;
  enabled: boolean;
  search: string;
  startDate: string | null;
  today: string;
}) {
  const key = JSON.stringify([userId, search, startDate, today]);
  const requestRef = useRef<AbortController | null>(null);
  const deletedIds = useRef(new Set<string>());
  const [page, setPage] = useState<ArchivePage>({ key: "", rows: [], nextCursor: null, loading: true, error: false });

  const load = useCallback(async (cursor: ArchiveCursor | null) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setPage((current) => cursor && current.key === key
      ? { ...current, loading: true, error: false }
      : { key, rows: [], nextCursor: null, loading: true, error: false });

    try {
      const query = supabase.from("journal_entries").select("*").eq("user_id", userId)
        .order("entry_date", { ascending: false })
        .order("entry_index", { ascending: false })
        .limit(pageSize + 1)
        .abortSignal(controller.signal);

      if (startDate) query.gte("entry_date", startDate).lte("entry_date", today);
      const match = search ? searchFilters(search) : "";
      const older = cursor
        ? `entry_date.lt.${cursor.entry_date},and(entry_date.eq.${cursor.entry_date},entry_index.lt.${cursor.entry_index})`
        : "";
      if (match && older) query.or(`and(or(${match}),or(${older}))`);
      else if (match || older) query.or(match || older);

      const { data, error } = await query.returns<JournalEntry[]>();
      if (controller.signal.aborted) return;
      if (error) throw error;

      const result = data ?? [];
      const batch = result.slice(0, pageSize);
      const nextCursor = result.length > pageSize ? batch[batch.length - 1] : null;
      setPage((current) => ({
        key,
        rows: [...(cursor ? current.rows : []), ...batch].filter((row) => !deletedIds.current.has(row.id)),
        nextCursor,
        loading: false,
        error: false,
      }));
    } catch {
      if (!controller.signal.aborted) setPage((current) => ({ ...current, loading: false, error: true }));
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [key, search, startDate, today, userId]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => void load(null), search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      requestRef.current?.abort();
    };
  }, [enabled, load, search]);

  const current = page.key === key ? page : null;
  return {
    rows: current?.rows ?? [],
    loading: current?.loading ?? true,
    error: current?.error ?? false,
    canLoadMore: Boolean(current?.nextCursor),
    loadMore: () => {
      if (current?.nextCursor && !requestRef.current) void load(current.nextCursor);
    },
    retry: () => void load(current?.nextCursor ?? null),
    remove: (id: string) => {
      deletedIds.current.add(id);
      setPage((value) => ({ ...value, rows: value.rows.filter((row) => row.id !== id) }));
    },
  };
}
