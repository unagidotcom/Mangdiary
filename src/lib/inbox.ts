export type InboxFilter = "matches" | "whispers" | "activity";

export type DbNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  is_read?: boolean;
  related_match_id: string | null;
  related_entry_id: string | null;
  created_at: string;
  unread_count?: number;
  unread_match_ids?: string[];
};

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  time: string;
  createdAt: string;
  unreadCount: number;
  unreadMatchIds: string[];
  relatedMatchId: string | null;
  relatedEntryId: string | null;
};

export type DbNotificationMatch = {
  id: string;
  user_a_id: string;
  entry_a_id: string | null;
  entry_b_id: string | null;
  consent_a: string;
  consent_b: string;
  share_a_entry_id: string | null;
  share_b_entry_id: string | null;
};

export function groupLegacyInbox(rows: DbNotification[], matches: DbNotificationMatch[], userId: string) {
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const groups = new Map<string, DbNotification>();

  for (const row of rows) {
    const isMatch = row.type === "dream_match";
    const isMessage = row.type === "message";
    if ((isMatch || isMessage) && !row.related_match_id) continue;

    const match = row.related_match_id ? matchesById.get(row.related_match_id) : undefined;
    if (isMatch && match && (match.user_a_id === userId ? match.consent_a : match.consent_b) !== "pending") continue;
    if (isMessage && match && (match.consent_a !== "accepted" || match.consent_b !== "accepted" || !match.share_a_entry_id || !match.share_b_entry_id)) continue;

    let key = row.id;
    if (isMatch && match?.entry_a_id && match.entry_b_id) {
      key = [match.entry_a_id, match.entry_b_id].sort().join(":");
    } else if (isMatch || isMessage) {
      key = row.related_match_id ?? row.id;
    }
    key = `${row.type}:${key}`;

    const group = groups.get(key) ?? { ...row, unread_count: 0, unread_match_ids: [] };
    if (!row.is_read) {
      group.unread_count = (group.unread_count ?? 0) + 1;
      if (isMatch) group.unread_match_ids?.push(row.id);
    }
    groups.set(key, group);
  }

  return Array.from(groups.values());
}

export function splitInbox(items: AppNotification[]): Record<InboxFilter, AppNotification[]> {
  const tabs: Record<InboxFilter, AppNotification[]> = { matches: [], whispers: [], activity: [] };
  for (const item of items) {
    if (item.type === "dream_match") tabs.matches.push(item);
    else if (item.type === "message") tabs.whispers.push(item);
    else tabs.activity.push(item);
  }
  return tabs;
}
