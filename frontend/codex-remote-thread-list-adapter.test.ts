import { describe, expect, spyOn, test } from "bun:test";
import type { ThreadMessage } from "@assistant-ui/react";
import { codexRemoteThreadListAdapter } from "./codex-remote-thread-list-adapter";

const readTextFromStream = async (stream: ReadableStream) => {
  const reader = stream.getReader();
  let text = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (
      typeof value === "object" &&
      value !== null &&
      "type" in value &&
      value.type === "text-delta" &&
      "textDelta" in value &&
      typeof value.textDelta === "string"
    ) {
      text += value.textDelta;
    }
  }

  return text;
};

describe("Codex remote thread list adapter", () => {
  test("injects the thread-scoped history provider", () => {
    expect(codexRemoteThreadListAdapter.unstable_Provider).toBeDefined();
  });

  test("list maps cursor to the thread API cursor param", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: [{ id: "thr_123", name: "Thread" }],
          nextCursor: "cursor_2",
          currentThreadId: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      codexRemoteThreadListAdapter.list({ after: "cursor_1" }),
    ).resolves.toEqual({
      threads: [
        expect.objectContaining({
          remoteId: "thr_123",
          title: "Thread",
          status: "regular",
        }),
      ],
      nextCursor: "cursor_2",
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/threads?cursor=cursor_1&limit=25&archived=false&sourceKinds=appServer%2Cvscode",
    );
    fetchSpy.mockRestore();
  });

  test("initialize creates a remote thread and returns its id", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          thread: { id: "thr_new" },
          currentThreadId: "thr_new",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      codexRemoteThreadListAdapter.initialize("__LOCALID_1"),
    ).resolves.toEqual({
      remoteId: "thr_new",
      externalId: undefined,
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/threads",
      expect.objectContaining({ method: "POST" }),
    );
    fetchSpy.mockRestore();
  });

  test("fetch reads thread metadata", async () => {
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          thread: { id: "thr:1", preview: "Preview" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(codexRemoteThreadListAdapter.fetch("thr:1")).resolves.toEqual(
      expect.objectContaining({
        remoteId: "thr:1",
        title: "Preview",
      }),
    );
    expect(fetchSpy).toHaveBeenCalledWith("/api/threads/thr%3A1");
    fetchSpy.mockRestore();
  });

  test("archive and unarchive call matching thread endpoints", async () => {
    const fetchSpy = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            threadId: "thr:1",
            currentThreadId: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            thread: { id: "thr:1" },
            currentThreadId: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    await expect(codexRemoteThreadListAdapter.archive("thr:1")).resolves.toBe(
      undefined,
    );
    await expect(codexRemoteThreadListAdapter.unarchive("thr:1")).resolves.toBe(
      undefined,
    );
    expect(fetchSpy.mock.calls.map((call) => call[0])).toEqual([
      "/api/threads/thr%3A1/archive",
      "/api/threads/thr%3A1/unarchive",
    ]);
    fetchSpy.mockRestore();
  });

  test("delete is explicitly unsupported", async () => {
    await expect(codexRemoteThreadListAdapter.delete("thr_123")).rejects.toThrow(
      "Deleting Codex threads is not supported",
    );
  });

  test("generateTitle streams the first user text prefix", async () => {
    const stream = await codexRemoteThreadListAdapter.generateTitle("thr_123", [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "abcdefghijklmnopqrstuvwxyz1234567890",
          },
        ],
      } as unknown as ThreadMessage,
    ]);

    await expect(readTextFromStream(stream)).resolves.toBe(
      "abcdefghijklmnopqrstuvwxyz1234",
    );
  });
});
