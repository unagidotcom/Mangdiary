import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { RangeEntry } from "../lib/journalAnalytics";

const batchSize = 200;
const noEntries: RangeEntry[] = [];

export function useJournalRange(userId: string, start: string, end: string, enabled: boolean, savedSnapshot: unknown) {
  const key = `${userId}/${start}/${end}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; rows: RangeEntry[]; status: "loading" | "ready" | "error" }>();

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setResult({ key, rows: noEntries, status: "loading" });

    void (async () => {
      const rows: RangeEntry[] = [];
      let cursor: RangeEntry | undefined;
      try {
        do {
          const query = supabase.from("journal_entries").select("id,entry_date,entry_index,content,summary,mood,themes")
            .eq("user_id", userId)
            .gte("entry_date", start)
            .lte("entry_date", end)
            .order("entry_date", { ascending: false })
            .order("entry_index", { ascending: false })
            .limit(batchSize)
            .abortSignal(controller.signal);
          if (cursor) query.or(`entry_date.lt.${cursor.entry_date},and(entry_date.eq.${cursor.entry_date},entry_index.lt.${cursor.entry_index})`);
          const { data, error } = await query.returns<RangeEntry[]>();
          if (controller.signal.aborted) return;
          if (error) throw error;
          const page = data ?? [];
          rows.push(...page);
          cursor = page.length === batchSize ? page[page.length - 1] : undefined;
        } while (cursor);

        setResult({ key, rows, status: "ready" });
      } catch {
        if (!controller.signal.aborted) setResult({ key, rows: noEntries, status: "error" });
      }
    })();
    return () => controller.abort();
  }, [attempt, enabled, end, key, savedSnapshot, start, userId]);

  return {
    rows: result?.key === key ? result.rows : noEntries,
    status: result?.key === key ? result.status : "loading" as const,
    retry: () => setAttempt((value) => value + 1),
  };
}
