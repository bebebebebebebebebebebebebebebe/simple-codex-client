import { describe, expect, test } from "bun:test";
import {
  codexTurnsToHistoryRepository,
  prependHistoryRepository,
} from "./codex-thread-history-mapper";

describe("Codex thread history mapper", () => {
  test("maps saved turns into an oldest-first repository", () => {
    const repository = codexTurnsToHistoryRepository([
      {
        id: "turn-new",
        items: [
          {
            type: "userMessage",
            id: "user-new",
            content: [{ type: "text", text: "second question" }],
          },
          {
            type: "agentMessage",
            id: "assistant-new",
            text: "second answer",
            phase: "final_answer",
          },
        ],
      },
      {
        id: "turn-old",
        items: [
          {
            type: "userMessage",
            id: "user-old",
            content: [
              { type: "text", text: "first" },
              { type: "image", url: "https://example.com/image.png" },
              { type: "text", text: "question" },
            ],
          },
          {
            type: "agentMessage",
            id: "assistant-old",
            text: "first answer",
            phase: null,
          },
        ],
      },
    ]);

    expect(
      repository.messages.map(({ message, parentId }) => ({
        id: message.id,
        role: message.role,
        text: message.content[0],
        parentId,
      })),
    ).toEqual([
      {
        id: "user-old",
        role: "user",
        text: { type: "text", text: "first\nquestion" },
        parentId: null,
      },
      {
        id: "assistant-old",
        role: "assistant",
        text: { type: "text", text: "first answer" },
        parentId: "user-old",
      },
      {
        id: "user-new",
        role: "user",
        text: { type: "text", text: "second question" },
        parentId: "assistant-old",
      },
      {
        id: "assistant-new",
        role: "assistant",
        text: { type: "text", text: "second answer" },
        parentId: "user-new",
      },
    ]);
  });

  test("ignores commentary, unknown items, and empty text", () => {
    const repository = codexTurnsToHistoryRepository([
      {
        id: "turn-1",
        items: [
          {
            type: "agentMessage",
            id: "commentary",
            text: "working",
            phase: "commentary",
          },
          { type: "plan", id: "plan", text: "plan" },
          { type: "userMessage", id: "empty-user", content: [] },
          {
            type: "agentMessage",
            id: "empty-assistant",
            text: " ",
            phase: "final_answer",
          },
        ],
      },
    ]);

    expect(repository.messages).toEqual([]);
  });

  test("creates stable fallback ids when Codex item ids are absent", () => {
    const repository = codexTurnsToHistoryRepository([
      {
        id: "turn-1",
        items: [
          { type: "userMessage", content: [{ type: "text", text: "hello" }] },
          { type: "agentMessage", text: "world", phase: "final_answer" },
        ],
      },
    ]);

    expect(repository.messages.map(({ message }) => message.id)).toEqual([
      "turn-1-user-0",
      "turn-1-assistant-1",
    ]);
  });

  test("prepends older history without replacing the current head or duplicates", () => {
    const older = codexTurnsToHistoryRepository([
      {
        id: "turn-old",
        items: [
          {
            type: "userMessage",
            id: "user-old",
            content: [{ type: "text", text: "old" }],
          },
          {
            type: "agentMessage",
            id: "assistant-old",
            text: "old answer",
            phase: "final_answer",
          },
        ],
      },
    ]);
    const current = {
      headId: "assistant-current",
      messages: [
        {
          parentId: null,
          message: {
            id: "user-current",
            role: "user" as const,
            content: [{ type: "text" as const, text: "current" }],
            createdAt: new Date(),
            attachments: [],
            metadata: { custom: {} },
          },
        },
        {
          parentId: "user-current",
          message: {
            id: "assistant-current",
            role: "assistant" as const,
            content: [{ type: "text" as const, text: "current answer" }],
            createdAt: new Date(),
            status: { type: "complete" as const, reason: "stop" as const },
            metadata: {
              unstable_state: null,
              unstable_annotations: [],
              unstable_data: [],
              steps: [],
              custom: {},
            },
          },
        },
      ],
    };

    expect(prependHistoryRepository(older, current)).toMatchObject({
      headId: "assistant-current",
      messages: [
        { parentId: null, message: { id: "user-old" } },
        { parentId: "user-old", message: { id: "assistant-old" } },
        { parentId: "assistant-old", message: { id: "user-current" } },
        { parentId: "user-current", message: { id: "assistant-current" } },
      ],
    });

    expect(prependHistoryRepository(current, current)).toBe(current);
  });
});
