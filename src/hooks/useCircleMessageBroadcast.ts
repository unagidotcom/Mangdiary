import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { circleMessageFields, circleMessageLimit } from "../lib/circleMessages";
import type { DbCircleMessage } from "../lib/circleMessages";
import { supabase } from "../lib/supabase";

const fallbackInterval = 1_000;
const reconciliationInterval = 30_000;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function useCircleMessageBroadcast(
  circleId: string | null,
  onMessages: (circleId: string, rows: DbCircleMessage[]) => void,
) {
  const leavingRef = useRef<Promise<unknown> | null>(null);

  useEffect(() => {
    if (!circleId) return;
    const room = circleId;
    const controller = new AbortController();
    const { signal } = controller;
    const fetchingIds = new Set<string>();
    let channel: RealtimeChannel | undefined;
    let joined = false;
    let syncing = false;
    let syncAgain = false;
    let timer: number | undefined;

    function scheduleSync() {
      window.clearTimeout(timer);
      if (signal.aborted || document.hidden || syncing) return;
      const delay = joined && supabase.realtime.isConnected() ? reconciliationInterval : fallbackInterval;
      timer = window.setTimeout(() => void syncHistory(), delay);
    }

    async function syncHistory() {
      if (signal.aborted || document.hidden) return;
      if (syncing) {
        syncAgain = true;
        return;
      }
      window.clearTimeout(timer);
      syncing = true;
      try {
        const { data, error } = await supabase.from("circle_messages")
          .select(circleMessageFields).eq("circle_id", room)
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .limit(circleMessageLimit).abortSignal(signal).returns<DbCircleMessage[]>();
        if (!signal.aborted && !error && data?.length) onMessages(room, data);
      } catch {
        // Keep the chat usable and retry on the next sync.
      } finally {
        syncing = false;
        if (syncAgain) {
          syncAgain = false;
          void syncHistory();
        } else scheduleSync();
      }
    }

    async function fetchMessage(id: string) {
      if (signal.aborted || fetchingIds.has(id)) return;
      fetchingIds.add(id);
      try {
        const { data, error } = await supabase.from("circle_messages")
          .select(circleMessageFields).eq("circle_id", room).eq("id", id)
          .abortSignal(signal).maybeSingle<DbCircleMessage>();
        if (signal.aborted) return;
        if (error) void syncHistory();
        else if (data) onMessages(room, [data]);
      } catch {
        void syncHistory();
      } finally {
        fetchingIds.delete(id);
      }
    }

    function onVisibilityChange() {
      if (document.hidden) window.clearTimeout(timer);
      else void syncHistory();
    }

    scheduleSync();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onVisibilityChange);

    void (async () => {
      await leavingRef.current;
      if (signal.aborted) return;
      channel = supabase.channel(`mangdiary-circle-messages:${room}`, { config: { private: true } });
      channel.on("broadcast", { event: "message" }, ({ payload }) => {
        const id: unknown = payload?.id;
        if (typeof id === "string" && uuid.test(id)) void fetchMessage(id);
      }).subscribe((status) => {
        if (signal.aborted) return;
        joined = status === "SUBSCRIBED";
        if (joined) void syncHistory();
        else scheduleSync();
      });
    })().catch(() => scheduleSync());

    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onVisibilityChange);
      if (channel) leavingRef.current = supabase.removeChannel(channel).catch(() => {});
    };
  }, [circleId, onMessages]);
}
