import { describe, expect, test } from "bun:test";
import { isCodexAuthRequiredError } from "./auth-error";
import { CodexWebSession } from "./codex-session";
import type { CodexUiEvent } from "./ui-events";

type TestSessionInternals = {
  client: {
    interruptTurn?: (params: {
      threadId: string;
      turnId: string;
    }) => Promise<unknown>;
    listThreads?: (params?: unknown) => Promise<unknown>;
    readThread?: (params: unknown) => Promise<unknown>;
    resumeThread?: (params: unknown) => Promise<unknown>;
    startThread?: (params: unknown) => Promise<unknown>;
    startTurn?: (params: unknown) => Promise<unknown>;
    listThreadTurns?: (params: unknown) => Promise<unknown>;
    archiveThread?: (params: unknown) => Promise<unknown>;
    unarchiveThread?: (params: unknown) => Promise<unknown>;
    readAccount?: (params: unknown) => Promise<unknown>;
    startChatGptLogin?: () => Promise<unknown>;
    cancelAccountLogin?: (params: unknown) => Promise<unknown>;
    logoutAccount?: () => Promise<unknown>;
    onNotification?: (method: string, listener: unknown) => () => void;
  } | null;
  started: boolean;
  threadId: string | null;
  activeTurn: {
    threadId: string;
    turnId: string;
    interrupting: boolean;
  } | null;
  pendingChatGptLogin: {
    loginId: string;
    authUrl: string;
  } | null;
};

const internalsOf = (session: CodexWebSession): TestSessionInternals => {
  return session as unknown as TestSessionInternals;
};

describe("CodexWebSession interrupt handling", () => {
  test("startNewThread starts a thread and stores the current thread id", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      startThread: async (params) => {
        calls.push(params);
        return {
          thread: { id: "thr_new" },
          model: "gpt-5-codex",
          modelProvider: "openai",
          serviceTier: null,
          cwd: "/repo",
        };
      },
    };

    await expect(session.startNewThread({ model: null })).resolves.toMatchObject({
      thread: { id: "thr_new" },
    });
    expect(calls).toEqual([{ model: null }]);
    expect(session.getCurrentThreadId()).toBe("thr_new");
  });

  test("resumeThread resumes a thread and stores the current thread id", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_old";
    internals.client = {
      resumeThread: async (params) => {
        calls.push(params);
        return {
          thread: { id: "thr_new" },
          model: "gpt-5-codex",
          modelProvider: "openai",
          serviceTier: null,
          cwd: "/repo",
        };
      },
    };

    await expect(session.resumeThread("thr_new")).resolves.toMatchObject({
      thread: { id: "thr_new" },
    });
    expect(calls).toEqual([{ threadId: "thr_new" }]);
    expect(session.getCurrentThreadId()).toBe("thr_new");
  });

  test("readThread and listThreads do not change the current thread id", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_current";
    internals.client = {
      readThread: async () => ({ thread: { id: "thr_other" } }),
      listThreads: async () => ({ data: [{ id: "thr_other" }] }),
    };

    await expect(session.readThread("thr_other")).resolves.toEqual({
      thread: { id: "thr_other" },
    });
    await expect(session.listThreads()).resolves.toEqual({
      data: [{ id: "thr_other" }],
    });
    expect(session.getCurrentThreadId()).toBe("thr_current");
  });

  test("listThreadTurns does not change the current thread id", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_current";
    internals.client = {
      listThreadTurns: async (params) => {
        calls.push(params);
        return { data: [], nextCursor: null, backwardsCursor: null };
      },
    };

    await expect(session.listThreadTurns("thr_other", { limit: 10 })).resolves.toEqual({
      data: [],
      nextCursor: null,
      backwardsCursor: null,
    });
    expect(calls).toEqual([{ threadId: "thr_other", limit: 10 }]);
    expect(session.getCurrentThreadId()).toBe("thr_current");
  });

  test("runTurn resumes the requested thread before starting a turn", async () => {
    const session = new CodexWebSession();
    const calls: Array<{ method: string; params: unknown }> = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_old";
    internals.client = {
      resumeThread: async (params) => {
        calls.push({ method: "resumeThread", params });
        return {
          thread: { id: "thr_new" },
          model: "gpt-5-codex",
          modelProvider: "openai",
          serviceTier: null,
          cwd: "/repo",
        };
      },
      startTurn: async (params) => {
        calls.push({ method: "startTurn", params });
        return { turn: { id: "turn_456" } };
      },
      onNotification: () => () => undefined,
    };

    const iterator = session
      .runTurn("hello", { threadId: "thr_new" })
      [Symbol.asyncIterator]();

    await expect(iterator.next()).resolves.toEqual({
      done: false,
      value: {
        type: "turn.started",
        threadId: "thr_new",
        turnId: "turn_456",
      } satisfies CodexUiEvent,
    });
    await iterator.return?.();

    expect(calls).toEqual([
      { method: "resumeThread", params: { threadId: "thr_new" } },
      {
        method: "startTurn",
        params: {
          threadId: "thr_new",
          input: [{ type: "text", text: "hello" }],
        },
      },
    ]);
    expect(session.getCurrentThreadId()).toBe("thr_new");
  });

  test("resumeThread rejects while an active turn is running", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      resumeThread: async () => {
        throw new Error("should not call resumeThread");
      },
    };
    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    };

    await expect(session.resumeThread("thr_other")).rejects.toThrow(
      "cannot switch thread while a turn is active",
    );
  });

  test("archiveThread rejects while an active turn is running", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      archiveThread: async () => {
        throw new Error("should not call archiveThread");
      },
    };
    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    };

    await expect(session.archiveThread("thr_123")).rejects.toThrow(
      "cannot switch thread while a turn is active",
    );
  });

  test("archiveThread clears the current thread when archiving it", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_current";
    internals.client = {
      archiveThread: async (params) => {
        calls.push(params);
        return {};
      },
    };

    await expect(session.archiveThread("thr_current")).resolves.toEqual({});
    expect(calls).toEqual([{ threadId: "thr_current" }]);
    expect(session.getCurrentThreadId()).toBeNull();
  });

  test("archiveThread keeps the current thread when archiving another thread", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_current";
    internals.client = {
      archiveThread: async () => ({}),
    };

    await expect(session.archiveThread("thr_other")).resolves.toEqual({});
    expect(session.getCurrentThreadId()).toBe("thr_current");
  });

  test("unarchiveThread does not change the current thread", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_current";
    internals.client = {
      unarchiveThread: async (params) => {
        calls.push(params);
        return { thread: { id: "thr_other" } };
      },
    };

    await expect(session.unarchiveThread("thr_other")).resolves.toEqual({
      thread: { id: "thr_other" },
    });
    expect(calls).toEqual([{ threadId: "thr_other" }]);
    expect(session.getCurrentThreadId()).toBe("thr_current");
  });

  test("interruptCurrentTurn returns no-active-turn without starting a client", async () => {
    const session = new CodexWebSession();

    await expect(session.interruptCurrentTurn()).resolves.toEqual({
      ok: false,
      status: "no-active-turn",
      message: "No active Codex turn to interrupt",
    });
  });

  test("interruptCurrentTurn sends turn interrupt for the active turn", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    };
    internals.client = {
      interruptTurn: async (params) => {
        calls.push(params);
        return {};
      },
    };

    await expect(session.interruptCurrentTurn()).resolves.toEqual({
      ok: true,
      status: "interrupt-requested",
      threadId: "thr_123",
      turnId: "turn_456",
    });
    expect(calls).toEqual([{ threadId: "thr_123", turnId: "turn_456" }]);
    expect(internals.activeTurn?.interrupting).toBe(true);
  });

  test("interruptCurrentTurn is idempotent while interruption is pending", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: true,
    };
    internals.client = {
      interruptTurn: async (params) => {
        calls.push(params);
        return {};
      },
    };

    await expect(session.interruptCurrentTurn()).resolves.toEqual({
      ok: true,
      status: "already-interrupting",
      threadId: "thr_123",
      turnId: "turn_456",
    });
    expect(calls).toEqual([]);
  });

  test("interruptCurrentTurn resets interrupting when the RPC request fails", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    };
    internals.client = {
      interruptTurn: async () => {
        throw new Error("interrupt failed");
      },
    };

    await expect(session.interruptCurrentTurn()).rejects.toThrow(
      "interrupt failed",
    );
    expect(internals.activeTurn).toMatchObject({
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    });
  });

  test("runTurn clears the active turn when the iterator is closed", async () => {
    const session = new CodexWebSession();
    const unsubscribers: Array<() => void> = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.threadId = "thr_123";
    internals.client = {
      startTurn: async () => ({ turn: { id: "turn_456" } }),
      onNotification: () => {
        const unsubscribe = () => undefined;
        unsubscribers.push(unsubscribe);
        return unsubscribe;
      },
    };

    const iterator = session.runTurn("hello")[Symbol.asyncIterator]();
    await expect(iterator.next()).resolves.toEqual({
      done: false,
      value: {
        type: "turn.started",
        threadId: "thr_123",
        turnId: "turn_456",
      } satisfies CodexUiEvent,
    });

    expect(internals.activeTurn).toMatchObject({
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    });

    await iterator.return?.();

    expect(internals.activeTurn).toBeNull();
    expect(unsubscribers).toHaveLength(10);
  });
});

describe("CodexWebSession auth handling", () => {
  test("readAuthState sends the default and explicit refreshToken values", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      readAccount: async (params) => {
        calls.push(params);
        return { account: null, requiresOpenaiAuth: false };
      },
    };

    await expect(session.readAuthState()).resolves.toMatchObject({
      status: "auth_not_required",
    });
    await expect(
      session.readAuthState({ refreshToken: true }),
    ).resolves.toMatchObject({
      status: "auth_not_required",
    });
    expect(calls).toEqual([
      { refreshToken: false },
      { refreshToken: true },
    ]);
  });

  test("startChatGptLogin reuses a pending browser login", async () => {
    const session = new CodexWebSession();
    let startCalls = 0;
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      startChatGptLogin: async () => {
        startCalls += 1;
        return {
          type: "chatgpt",
          loginId: "login_123",
          authUrl: "https://chatgpt.com/auth",
        };
      },
    };

    const expected = {
      status: "authenticating",
      pendingLogin: {
        loginId: "login_123",
        authUrl: "https://chatgpt.com/auth",
      },
    };
    await expect(session.startChatGptLogin()).resolves.toMatchObject(expected);
    await expect(session.startChatGptLogin()).resolves.toMatchObject(expected);
    expect(startCalls).toBe(1);
  });

  test("readAuthState converts account RPC failures to auth_failed", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      readAccount: async () => {
        throw new Error("account read failed");
      },
    };

    await expect(session.readAuthState()).resolves.toMatchObject({
      status: "auth_failed",
      error: "account read failed",
    });
  });

  test("startChatGptLogin converts login RPC failures to auth_failed", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      startChatGptLogin: async () => {
        throw new Error("login start failed");
      },
    };

    await expect(session.startChatGptLogin()).resolves.toMatchObject({
      status: "auth_failed",
      error: "login start failed",
    });
  });

  test("readAuthState reports and clears a pending browser login", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);
    const responses = [
      { account: null, requiresOpenaiAuth: true },
      {
        account: {
          type: "chatgpt",
          email: "user@example.com",
          planType: "plus",
        },
        requiresOpenaiAuth: true,
      },
    ];

    internals.started = true;
    internals.pendingChatGptLogin = {
      loginId: "login_123",
      authUrl: "https://chatgpt.com/auth",
    };
    internals.client = {
      readAccount: async () => responses.shift(),
    };

    await expect(session.readAuthState()).resolves.toMatchObject({
      status: "authenticating",
      pendingLogin: { loginId: "login_123" },
    });
    await expect(session.readAuthState()).resolves.toMatchObject({
      status: "authenticated",
    });
    expect(internals.pendingChatGptLogin).toBeNull();
  });

  test("cancelChatGptLogin clears matching pending login and reads account state", async () => {
    const session = new CodexWebSession();
    const calls: unknown[] = [];
    const internals = internalsOf(session);

    internals.started = true;
    internals.pendingChatGptLogin = {
      loginId: "login_123",
      authUrl: "https://chatgpt.com/auth",
    };
    internals.client = {
      cancelAccountLogin: async (params) => {
        calls.push(params);
        return { status: "notFound" };
      },
      readAccount: async () => ({
        account: null,
        requiresOpenaiAuth: true,
      }),
    };

    await expect(session.cancelChatGptLogin(" login_123 ")).resolves.toEqual({
      status: "unauthenticated",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: null,
    });
    expect(calls).toEqual([{ loginId: "login_123" }]);
    expect(internals.pendingChatGptLogin).toBeNull();
  });

  test("cancelChatGptLogin rejects an empty login id without an RPC call", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);
    let cancelCalls = 0;

    internals.started = true;
    internals.client = {
      cancelAccountLogin: async () => {
        cancelCalls += 1;
        return { status: "canceled" };
      },
    };

    await expect(session.cancelChatGptLogin("  ")).resolves.toMatchObject({
      status: "auth_failed",
      error: "ChatGPT login ID is required to cancel login",
    });
    expect(cancelCalls).toBe(0);
  });

  test("logoutAccount clears pending login and reads account state", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);
    let logoutCalls = 0;

    internals.started = true;
    internals.pendingChatGptLogin = {
      loginId: "login_123",
      authUrl: "https://chatgpt.com/auth",
    };
    internals.client = {
      logoutAccount: async () => {
        logoutCalls += 1;
        return {};
      },
      readAccount: async () => ({
        account: null,
        requiresOpenaiAuth: true,
      }),
    };

    await expect(session.logoutAccount()).resolves.toMatchObject({
      status: "unauthenticated",
    });
    expect(logoutCalls).toBe(1);
    expect(internals.pendingChatGptLogin).toBeNull();
  });

  test("logoutAccount rejects while a turn is active", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.activeTurn = {
      threadId: "thr_123",
      turnId: "turn_456",
      interrupting: false,
    };

    await expect(session.logoutAccount()).rejects.toThrow(
      "cannot log out while a turn is active",
    );
  });

  test("stop clears pending browser login", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.pendingChatGptLogin = {
      loginId: "login_123",
      authUrl: "https://chatgpt.com/auth",
    };

    await session.stop();
    expect(internals.pendingChatGptLogin).toBeNull();
  });

  test("assertCanStartTurn permits usable account states", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);
    const responses = [
      { account: { type: "apiKey" }, requiresOpenaiAuth: true },
      { account: null, requiresOpenaiAuth: false },
    ];

    internals.started = true;
    internals.client = {
      readAccount: async () => responses.shift(),
    };

    await expect(session.assertCanStartTurn()).resolves.toBeUndefined();
    await expect(session.assertCanStartTurn()).resolves.toBeUndefined();
  });

  test("assertCanStartTurn throws a state-aware auth error", async () => {
    const session = new CodexWebSession();
    const internals = internalsOf(session);

    internals.started = true;
    internals.client = {
      readAccount: async () => ({
        account: null,
        requiresOpenaiAuth: true,
      }),
    };

    try {
      await session.assertCanStartTurn();
      throw new Error("expected assertCanStartTurn to throw");
    } catch (error) {
      expect(isCodexAuthRequiredError(error)).toBe(true);
      if (isCodexAuthRequiredError(error)) {
        expect(error.authState.status).toBe("unauthenticated");
      }
    }
  });
});
