import { describe, expect, test } from "bun:test";

import {
  checkingCodexAuthViewState,
  getCodexComposerBlockedReason,
  getCodexComposerPlaceholder,
  isCodexAuthRunnable,
  isCodexComposerSubmittable,
  toCodexAuthFailedViewState,
  type CodexAuthPendingAction,
  type CodexAuthViewState,
} from "./codex-auth-view-state";

const authStates = {
  checking: checkingCodexAuthViewState,
  authenticated: {
    ok: true,
    status: "authenticated",
    account: { type: "chatgpt" },
    requiresOpenaiAuth: true,
    pendingLogin: null,
    error: null,
  },
  auth_not_required: {
    ok: true,
    status: "auth_not_required",
    account: null,
    requiresOpenaiAuth: false,
    pendingLogin: null,
    error: null,
  },
  unauthenticated: {
    ok: true,
    status: "unauthenticated",
    account: null,
    requiresOpenaiAuth: true,
    pendingLogin: null,
    error: null,
  },
  authenticating: {
    ok: true,
    status: "authenticating",
    account: null,
    requiresOpenaiAuth: true,
    pendingLogin: {
      loginId: "login-123",
      authUrl: "https://chatgpt.com/auth",
    },
    error: null,
  },
  auth_failed: {
    ok: true,
    status: "auth_failed",
    account: null,
    requiresOpenaiAuth: null,
    pendingLogin: null,
    error: "status failed",
  },
} satisfies Record<string, CodexAuthViewState>;

describe("Codex auth view state", () => {
  test("uses a frontend-only checking state before the initial request completes", () => {
    expect(checkingCodexAuthViewState).toEqual({
      status: "checking",
      account: null,
      requiresOpenaiAuth: null,
      pendingLogin: null,
      error: null,
    });
  });

  test("converts errors to auth_failed with nullable auth requirements", () => {
    expect(toCodexAuthFailedViewState(new Error("status failed"))).toEqual({
      ok: true,
      status: "auth_failed",
      account: null,
      requiresOpenaiAuth: null,
      pendingLogin: null,
      error: "status failed",
    });
  });

  test("uses strings and fallback text for unknown errors", () => {
    expect(toCodexAuthFailedViewState("transport failed")).toMatchObject({
      status: "auth_failed",
      error: "transport failed",
    });
    expect(toCodexAuthFailedViewState(null, "fallback")).toMatchObject({
      status: "auth_failed",
      error: "fallback",
    });
  });

  test("allows Codex runs only for authenticated and auth_not_required states", () => {
    expect(isCodexAuthRunnable(authStates.authenticated)).toBe(true);
    expect(isCodexAuthRunnable(authStates.auth_not_required)).toBe(true);
    expect(isCodexAuthRunnable(authStates.checking)).toBe(false);
    expect(isCodexAuthRunnable(authStates.unauthenticated)).toBe(false);
    expect(isCodexAuthRunnable(authStates.authenticating)).toBe(false);
    expect(isCodexAuthRunnable(authStates.auth_failed)).toBe(false);
  });

  test("blocks composer submits while an auth action is pending", () => {
    expect(
      isCodexComposerSubmittable(authStates.authenticated, null),
    ).toBe(true);
    expect(
      isCodexComposerSubmittable(authStates.auth_not_required, null),
    ).toBe(true);

    const pendingActions: Exclude<CodexAuthPendingAction, null>[] = [
      "refresh",
      "start_login",
      "cancel_login",
      "logout",
    ];

    for (const pendingAction of pendingActions) {
      expect(
        isCodexComposerSubmittable(authStates.authenticated, pendingAction),
      ).toBe(false);
      expect(
        isCodexComposerSubmittable(authStates.auth_not_required, pendingAction),
      ).toBe(false);
    }
  });

  test("returns blocked reasons for auth states and pending actions", () => {
    expect(getCodexComposerBlockedReason(authStates.authenticated, null)).toBe(
      null,
    );
    expect(
      getCodexComposerBlockedReason(authStates.auth_not_required, null),
    ).toBe(null);
    expect(getCodexComposerBlockedReason(authStates.checking, null)).toBe(
      "Codexの認証状態を確認中です。",
    );
    expect(
      getCodexComposerBlockedReason(authStates.unauthenticated, null),
    ).toBe("Codexを利用するにはChatGPTログインが必要です。");
    expect(
      getCodexComposerBlockedReason(authStates.authenticating, null),
    ).toBe("ログイン完了後に送信できます。");
    expect(getCodexComposerBlockedReason(authStates.auth_failed, null)).toBe(
      "Codexの認証状態を確認できませんでした。",
    );

    expect(
      getCodexComposerBlockedReason(authStates.authenticated, "refresh"),
    ).toBe("Codexの認証状態を確認中です。");
    expect(
      getCodexComposerBlockedReason(authStates.authenticated, "start_login"),
    ).toBe("ChatGPTログインを開始しています。");
    expect(
      getCodexComposerBlockedReason(authStates.authenticated, "cancel_login"),
    ).toBe("ChatGPTログインをキャンセルしています。");
    expect(
      getCodexComposerBlockedReason(authStates.authenticated, "logout"),
    ).toBe("Codexからログアウトしています。");
  });

  test("returns concise composer placeholders without duplicating card copy", () => {
    expect(getCodexComposerPlaceholder(authStates.authenticated, null)).toBe(
      "Send a message...",
    );
    expect(getCodexComposerPlaceholder(authStates.auth_not_required, null)).toBe(
      "Send a message...",
    );

    expect(getCodexComposerPlaceholder(authStates.checking, null)).toBe(
      "利用するにはログインが必要です。",
    );
    expect(getCodexComposerPlaceholder(authStates.unauthenticated, null)).toBe(
      "利用するにはログインが必要です。",
    );
    expect(getCodexComposerPlaceholder(authStates.authenticating, null)).toBe(
      "利用するにはログインが必要です。",
    );
    expect(getCodexComposerPlaceholder(authStates.auth_failed, null)).toBe(
      "利用するにはログインが必要です。",
    );

    expect(getCodexComposerPlaceholder(authStates.authenticated, "refresh")).toBe(
      "認証操作の完了後に送信できます。",
    );
    expect(getCodexComposerPlaceholder(authStates.authenticated, "logout")).toBe(
      "認証操作の完了後に送信できます。",
    );
  });
});
