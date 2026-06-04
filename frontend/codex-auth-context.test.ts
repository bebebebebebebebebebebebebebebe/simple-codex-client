import { describe, expect, test } from "bun:test";

import {
  CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS,
  canPollCodexAuthStatus,
  fetchCodexAuthStatusWithFallback,
  hasCodexAuthPollingTimedOut,
  refreshCodexAuthStatusForPolling,
  toCodexAuthPollingTimeoutState,
} from "./codex-auth-context";
import type { CodexAuthApiState } from "./codex-auth-api";
import type { CodexAuthViewState } from "./codex-auth-view-state";

const authenticatedState: CodexAuthApiState = {
  ok: true,
  status: "authenticated",
  account: { type: "chatgpt", email: "user@example.com" },
  requiresOpenaiAuth: true,
  pendingLogin: null,
  error: null,
};

const authFailedState: CodexAuthApiState = {
  ok: true,
  status: "auth_failed",
  account: null,
  requiresOpenaiAuth: null,
  pendingLogin: null,
  error: "account read failed",
};

const authenticatingState: CodexAuthApiState = {
  ok: true,
  status: "authenticating",
  account: null,
  requiresOpenaiAuth: true,
  pendingLogin: {
    loginId: "login-123",
    authUrl: "https://chatgpt.com/auth",
  },
  error: null,
};

describe("Codex auth context refresh fallback", () => {
  test("recovers with refreshToken=true when the initial status request throws", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      if (calls.length === 1) {
        throw new Error("status request failed");
      }
      return authenticatedState;
    };

    await expect(
      fetchCodexAuthStatusWithFallback({}, fetchStatus),
    ).resolves.toEqual(authenticatedState);
    expect(calls).toEqual([{}, { refreshToken: true }]);
  });

  test("recovers with refreshToken=true when the initial status is auth_failed", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      return calls.length === 1 ? authFailedState : authenticatedState;
    };

    await expect(
      fetchCodexAuthStatusWithFallback({}, fetchStatus),
    ).resolves.toEqual(authenticatedState);
    expect(calls).toEqual([{}, { refreshToken: true }]);
  });

  test("does not retry again when refreshToken=true is already requested", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      return authFailedState;
    };

    await expect(
      fetchCodexAuthStatusWithFallback({ refreshToken: true }, fetchStatus),
    ).resolves.toEqual(authFailedState);
    expect(calls).toEqual([{ refreshToken: true }]);
  });

  test("returns auth_failed when both the initial status request and fallback retry fail", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      throw new Error(
        options.refreshToken ? "refresh retry failed" : "status request failed",
      );
    };

    await expect(
      fetchCodexAuthStatusWithFallback({}, fetchStatus),
    ).resolves.toMatchObject({
      status: "auth_failed",
      error: "refresh retry failed",
    });
    expect(calls).toEqual([{}, { refreshToken: true }]);
  });
});

describe("Codex auth polling helpers", () => {
  test("allows background refresh only while authenticating and no manual action is pending", () => {
    expect(canPollCodexAuthStatus(authenticatingState, null)).toBe(true);
    expect(canPollCodexAuthStatus(authenticatedState, null)).toBe(false);
    expect(canPollCodexAuthStatus(authFailedState, null)).toBe(false);
    expect(canPollCodexAuthStatus(authenticatingState, "refresh")).toBe(false);
    expect(canPollCodexAuthStatus(authenticatingState, "cancel_login")).toBe(
      false,
    );
  });

  test("detects the five minute polling timeout boundary", () => {
    const startedAt = 1_000;

    expect(
      hasCodexAuthPollingTimedOut(
        startedAt,
        startedAt + CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS - 1,
      ),
    ).toBe(false);
    expect(
      hasCodexAuthPollingTimedOut(
        startedAt,
        startedAt + CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS,
      ),
    ).toBe(true);
  });

  test("keeps pending login details when converting a polling timeout to auth_failed", () => {
    expect(toCodexAuthPollingTimeoutState(authenticatingState)).toMatchObject({
      status: "auth_failed",
      pendingLogin: authenticatingState.pendingLogin,
      error:
        "ChatGPTログインの確認が5分以内に完了しませんでした。認証状態を再確認するか、ログイン画面をもう一度開いてください。",
    });
  });

  test("polling refresh requests refreshToken=true and applies authenticated results", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      return authenticatedState;
    };

    await expect(
      refreshCodexAuthStatusForPolling({
        authState: authenticatingState,
        pendingAction: null,
        loginStartedAt: 10_000,
        now: 11_000,
        fetchStatus,
      }),
    ).resolves.toEqual({
      status: "refreshed",
      state: authenticatedState,
    });
    expect(calls).toEqual([{ refreshToken: true }]);
  });

  test("polling refresh skips non-authenticating states and pending manual actions", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      return authenticatedState;
    };

    await expect(
      refreshCodexAuthStatusForPolling({
        authState: authenticatedState,
        pendingAction: null,
        loginStartedAt: 10_000,
        fetchStatus,
      }),
    ).resolves.toEqual({ status: "skipped" });
    await expect(
      refreshCodexAuthStatusForPolling({
        authState: authenticatingState,
        pendingAction: "refresh",
        loginStartedAt: 10_000,
        fetchStatus,
      }),
    ).resolves.toEqual({ status: "skipped" });
    expect(calls).toEqual([]);
  });

  test("polling refresh times out without calling the status API", async () => {
    const calls: Array<{ refreshToken?: boolean }> = [];
    const fetchStatus = async (options: { refreshToken?: boolean } = {}) => {
      calls.push(options);
      return authenticatedState;
    };

    const result = await refreshCodexAuthStatusForPolling({
      authState: authenticatingState,
      pendingAction: null,
      loginStartedAt: 10_000,
      now: 10_000 + CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS,
      fetchStatus,
    });

    expect(result.status).toBe("timed_out");
    expect(
      (result as Extract<typeof result, { status: "timed_out" }>).state,
    ).toMatchObject({
      status: "auth_failed",
      pendingLogin: authenticatingState.pendingLogin,
    });
    expect(calls).toEqual([]);
  });

  test("polling helper can be reused for focus-triggered immediate refreshes", async () => {
    const fetchStatus = async () => authenticatedState;

    const result = await refreshCodexAuthStatusForPolling({
      authState: authenticatingState,
      pendingAction: null,
      loginStartedAt: 10_000,
      now: 10_001,
      fetchStatus,
    });

    expect((result as { state?: CodexAuthViewState }).state?.status).toBe(
      "authenticated",
    );
  });
});
