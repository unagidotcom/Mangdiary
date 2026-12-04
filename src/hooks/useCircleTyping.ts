import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

const sendInterval = 1400;
const localIdleTime = 3000;
const remoteExpiry = 4500;

type TypingConnection = {
  channel: RealtimeChannel;
  senderKey: string;
  lastSentAt: number | null;
  stopTimer?: number;
};

function broadcastTyping(connection: TypingConnection, active: boolean) {
  if (connection.channel.state !== "joined" || !supabase.realtime.isConnected()) return;
  void connection.channel.send({
    type: "broadcast",
    event: "typing",
    payload: { sender: connection.senderKey, active },
  }).catch(() => {});
}

export function useCircleTyping(circleId: string | null, userId: string) {
  const connectionRef = useRef<TypingConnection | null>(null);
  const leavingRef = useRef<Promise<unknown> | null>(null);
  const [typingCircle, setTypingCircle] = useState<string | null>(null);

  const stopTyping = useCallback(() => {
    const connection = connectionRef.current;
    if (!connection) return;
    window.clearTimeout(connection.stopTimer);
    if (connection.lastSentAt !== null) broadcastTyping(connection, false);
    connection.lastSentAt = null;
  }, []);

  const noteTyping = useCallback(() => {
    const connection = connectionRef.current;
    if (!connection || connection.channel.state !== "joined") return;
    const now = Date.now();
    if (connection.lastSentAt === null || now - connection.lastSentAt >= sendInterval) {
      broadcastTyping(connection, true);
      connection.lastSentAt = now;
    }
    window.clearTimeout(connection.stopTimer);
    connection.stopTimer = window.setTimeout(stopTyping, localIdleTime);
  }, [stopTyping]);

  useEffect(() => {
    setTypingCircle(null);
    if (!circleId || !window.crypto?.subtle) return;

    let stopped = false;
    let remoteTimer: number | undefined;
    let channel: RealtimeChannel | undefined;

    void (async () => {
      await leavingRef.current;
      // A room-specific key distinguishes the user's own tabs without broadcasting account IDs.
      const bytes = new TextEncoder().encode(`${circleId}:${userId}`);
      const digest = await window.crypto.subtle.digest("SHA-256", bytes);
      if (stopped) return;

      const senderKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      channel = supabase.channel(`mangdiary-circle-typing:${circleId}`, { config: { private: true } });
      connectionRef.current = { channel, senderKey, lastSentAt: null };

      channel.on("broadcast", { event: "typing" }, ({ payload }) => {
        if (stopped || typeof payload?.sender !== "string" || payload.sender === senderKey || typeof payload.active !== "boolean") return;
        window.clearTimeout(remoteTimer);
        setTypingCircle(payload.active ? circleId : null);
        if (payload.active) remoteTimer = window.setTimeout(() => setTypingCircle(null), remoteExpiry);
      }).subscribe();
    })().catch(() => {});

    return () => {
      stopped = true;
      window.clearTimeout(remoteTimer);
      stopTyping();
      connectionRef.current = null;
      if (channel) leavingRef.current = supabase.removeChannel(channel).catch(() => {});
    };
  }, [circleId, stopTyping, userId]);

  return { otherTyping: Boolean(circleId && typingCircle === circleId), noteTyping, stopTyping };
}
