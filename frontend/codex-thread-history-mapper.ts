import {
  ExportedMessageRepository,
  type ThreadMessageLike,
} from "@assistant-ui/react";

type HistoryRepository = ReturnType<typeof ExportedMessageRepository.fromArray>;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null;
};

const asString = (value: unknown): string | undefined => {
  return typeof value === "string" ? value : undefined;
};

const createMessageId = (
  turnId: string,
  itemId: string | undefined,
  role: "user" | "assistant",
  itemIndex: number,
): string => {
  return itemId ?? `${turnId}-${role}-${itemIndex}`;
};

const getUserText = (content: unknown): string => {
  if (!Array.isArray(content)) return "";

  return content
    .map((part) => {
      if (!isRecord(part) || part["type"] !== "text") return "";
      return asString(part["text"]) ?? "";
    })
    .filter(Boolean)
    .join("\n");
};

/**
 * Codex App Server の保存済み turn を assistant-ui の履歴 repository に変換する。
 *
 * MVP では user text と assistant final answer だけを復元する。入力は REST API
 * 境界の unknown 値なので、未知の item や不完全な item は無視する。
 *
 * @param turns `thread/turns/list` が新しい順で返した turn 配列。
 * @returns assistant-ui に import できる、古い順に接続済みの repository。
 */
export function codexTurnsToHistoryRepository(
  turns: unknown[],
): HistoryRepository {
  const messages: ThreadMessageLike[] = [];

  for (const [turnIndex, rawTurn] of [...turns].reverse().entries()) {
    if (!isRecord(rawTurn)) continue;

    const turnId = asString(rawTurn["id"]) ?? `turn-${turnIndex}`;
    const items = Array.isArray(rawTurn["items"]) ? rawTurn["items"] : [];

    for (const [itemIndex, rawItem] of items.entries()) {
      if (!isRecord(rawItem)) continue;

      const itemId = asString(rawItem["id"]);
      if (rawItem["type"] === "userMessage") {
        const text = getUserText(rawItem["content"]);
        if (!text.trim()) continue;

        messages.push({
          id: createMessageId(turnId, itemId, "user", itemIndex),
          role: "user",
          content: [{ type: "text", text }],
        });
        continue;
      }

      if (
        rawItem["type"] === "agentMessage" &&
        (rawItem["phase"] === "final_answer" || rawItem["phase"] === null)
      ) {
        const text = asString(rawItem["text"]) ?? "";
        if (!text.trim()) continue;

        messages.push({
          id: createMessageId(turnId, itemId, "assistant", itemIndex),
          role: "assistant",
          content: [{ type: "text", text }],
          status: { type: "complete", reason: "stop" },
        });
      }
    }
  }

  return ExportedMessageRepository.fromArray(messages);
}

/**
 * 追加取得した古い履歴を、現在の assistant-ui repository の root 側へ連結する。
 *
 * 現在の head と branch は維持し、cursor の境界で再取得された message id は
 * 重複追加しない。
 *
 * @param older 追加取得した古い履歴 repository。
 * @param current 画面に表示中の repository。
 * @returns 古い履歴を prepend した repository。
 */
export function prependHistoryRepository(
  older: HistoryRepository,
  current: HistoryRepository,
): HistoryRepository {
  const currentIds = new Set(current.messages.map(({ message }) => message.id));
  const olderMessages = older.messages.filter(
    ({ message }) => !currentIds.has(message.id),
  );

  if (olderMessages.length === 0) return current;

  const olderHeadId = olderMessages.at(-1)?.message.id ?? null;
  const currentMessages = current.messages.map((item) => {
    if (item.parentId !== null) return item;
    return { ...item, parentId: olderHeadId };
  });

  return {
    headId:
      current.headId ??
      current.messages.at(-1)?.message.id ??
      older.headId ??
      olderHeadId,
    messages: [...olderMessages, ...currentMessages],
  };
}
