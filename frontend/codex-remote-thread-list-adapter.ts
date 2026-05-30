import type {
  RemoteThreadListAdapter,
  ThreadMessage,
} from "@assistant-ui/react";
import { createAssistantStream } from "assistant-stream";
import {
  archiveCodexThread,
  listCodexThreads,
  readCodexThread,
  startCodexThread,
  unarchiveCodexThread,
} from "./codex-thread-api";
import { toRemoteThreadMetadata } from "./codex-remote-thread-mapper";

const getFirstUserText = (messages: readonly ThreadMessage[]): string => {
  const firstUserMessage = messages.find((message) => message.role === "user");
  const textPart = firstUserMessage?.content.find(
    (part) => part.type === "text",
  );

  return textPart?.type === "text" ? textPart.text.trim() : "";
};

/**
 * Codex App Server の thread API を assistant-ui RemoteThreadListRuntime へ接続する adapter。
 *
 * message 本文の履歴復元は扱わず、thread metadata の一覧・作成・取得・archive のみを担当する。
 */
export const codexRemoteThreadListAdapter: RemoteThreadListAdapter = {
  async list(params) {
    const result = await listCodexThreads({
      cursor: params?.after,
      limit: 25,
      archived: false,
      sourceKinds: ["appServer", "vscode"],
    });

    return {
      threads: result.data.map((thread) =>
        toRemoteThreadMetadata(thread, { archived: false }),
      ),
      nextCursor: result.nextCursor ?? undefined,
    };
  },

  async initialize() {
    const result = await startCodexThread();

    return {
      remoteId: result.thread.id,
      externalId: undefined,
    };
  },

  async fetch(remoteId) {
    const result = await readCodexThread(remoteId);
    return toRemoteThreadMetadata(result.thread);
  },

  async archive(remoteId) {
    await archiveCodexThread(remoteId);
  },

  async unarchive(remoteId) {
    await unarchiveCodexThread(remoteId);
  },

  async delete() {
    throw new Error("Deleting Codex threads is not supported. Use archive.");
  },

  async rename() {
    // Codex App Server の title 更新 API がないため、runtime の楽観更新だけを許容する。
  },

  async generateTitle(_remoteId, messages) {
    const title = getFirstUserText(messages).slice(0, 30) || "New Chat";

    return createAssistantStream((controller) => {
      controller.appendText(title);
    });
  },
};
