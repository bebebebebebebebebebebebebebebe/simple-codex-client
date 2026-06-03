import type { CodexAuthApiState } from "./codex-auth-api";

/**
 * Frontend が初回認証確認中にだけ使う view state。
 */
export type CodexAuthCheckingState = {
  status: "checking";
  account: null;
  requiresOpenaiAuth: null;
  pendingLogin: null;
  error: null;
};

/**
 * Backend 認証状態に初回確認中を加えた frontend 専用 view state。
 */
export type CodexAuthViewState = CodexAuthCheckingState | CodexAuthApiState;

/**
 * 認証カード上で実行中の操作。
 */
export type CodexAuthPendingAction =
  | "refresh"
  | "start_login"
  | "cancel_login"
  | "logout"
  | null;

/**
 * 初回認証確認中の view state。
 */
export const checkingCodexAuthViewState: CodexAuthCheckingState = {
  status: "checking",
  account: null,
  requiresOpenaiAuth: null,
  pendingLogin: null,
  error: null,
};

/**
 * 不明な例外を認証カードで表示可能な失敗状態へ変換する。
 *
 * @param error - API request または UI 操作で発生した例外。
 * @param fallback - message を取得できない場合の表示文言。
 * @returns frontend で表示できる認証失敗状態。
 */
export function toCodexAuthFailedViewState(
  error: unknown,
  fallback = "Codex App Serverとの通信に失敗しました。",
): CodexAuthApiState {
  return {
    ok: true,
    status: "auth_failed",
    account: null,
    requiresOpenaiAuth: null,
    pendingLogin: null,
    error:
      error instanceof Error
        ? error.message
        : typeof error === "string" && error.trim()
          ? error
          : fallback,
  };
}
