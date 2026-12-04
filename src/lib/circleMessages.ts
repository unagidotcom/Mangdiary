export const circleMessageFields = "id, circle_id, sender_id, content, created_at";
export const circleMessageLimit = 100;

export type DbCircleMessage = {
  id: string;
  circle_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  author: "you" | "other";
  body: string;
  createdAt: string;
};

export function messageFromDb(item: DbCircleMessage, userId: string): ChatMessage {
  return {
    id: item.id,
    author: item.sender_id === userId ? "you" : "other",
    body: item.content,
    createdAt: item.created_at,
  };
}

export function mergeCircleMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const known = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) known.set(message.id, message);
  const merged = [...known.values()].sort((a, b) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt)
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id),
  ).slice(-circleMessageLimit);

  if (merged.length === current.length && merged.every((message, index) => {
    const previous = current[index];
    return message.id === previous.id && message.author === previous.author
      && message.body === previous.body && message.createdAt === previous.createdAt;
  })) return current;
  return merged;
}
