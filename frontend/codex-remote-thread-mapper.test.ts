import { describe, expect, test } from "bun:test";
import { toRemoteThreadMetadata } from "./codex-remote-thread-mapper";

describe("Codex remote thread mapper", () => {
  test("maps thread id to remoteId and name to title", () => {
    expect(
      toRemoteThreadMetadata({
        id: "thr_123",
        name: "Named thread",
      }),
    ).toMatchObject({
      remoteId: "thr_123",
      title: "Named thread",
      status: "regular",
    });
  });

  test("uses preview as title fallback", () => {
    expect(
      toRemoteThreadMetadata({
        id: "thr_123",
        preview: "Preview title",
      }),
    ).toMatchObject({
      title: "Preview title",
    });
  });

  test("uses New Chat as final title fallback", () => {
    expect(toRemoteThreadMetadata({ id: "thr_123" })).toMatchObject({
      title: "New Chat",
    });
  });

  test("maps archived threads to archived status", () => {
    expect(
      toRemoteThreadMetadata({
        id: "thr_123",
        archived: true,
      }),
    ).toMatchObject({
      status: "archived",
    });
  });

  test("stores Codex runtime status in custom metadata", () => {
    const runtimeStatus = {
      type: "running",
      activeFlags: ["waitingOnApproval"],
    };

    expect(
      toRemoteThreadMetadata({
        id: "thr_123",
        createdAt: 1,
        updatedAt: 2,
        modelProvider: "openai",
        status: runtimeStatus,
      }),
    ).toMatchObject({
      custom: {
        createdAt: 1,
        updatedAt: 2,
        modelProvider: "openai",
        runtimeStatus,
      },
    });
  });
});
