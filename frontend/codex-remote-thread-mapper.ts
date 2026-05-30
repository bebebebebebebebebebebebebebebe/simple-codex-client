import type { RemoteThreadListAdapter } from "@assistant-ui/react";
import type { CodexThreadSummary } from "./codex-thread-api";

export type CodexRemoteThreadMetadata = Awaited<
  ReturnType<RemoteThreadListAdapter["fetch"]>
>;

const getThreadTitle = (thread: CodexThreadSummary): string => {
  return thread.name?.trim() || thread.preview?.trim() || "New Chat";
};

/**
 * Codex thread summary を assistant-ui の remote thread metadata へ変換する。
 *
 * @param thread - backend API が返した Codex thread summary。
 * @param options - archive 状態を明示的に上書きするための表示 option。
 * @returns RemoteThreadListRuntime が扱う thread metadata。
 */
export function toRemoteThreadMetadata(
  thread: CodexThreadSummary,
  options: { archived?: boolean } = {},
): CodexRemoteThreadMetadata {
  const archived = options.archived ?? thread.archived === true;

  return {
    remoteId: thread.id,
    title: getThreadTitle(thread),
    status: archived ? "archived" : "regular",
    custom: {
      preview: thread.preview ?? null,
      createdAt: thread.createdAt ?? null,
      updatedAt: thread.updatedAt ?? null,
      modelProvider: thread.modelProvider ?? null,
      runtimeStatus: thread.status ?? null,
      ephemeral: thread.ephemeral ?? null,
    },
  };
}
