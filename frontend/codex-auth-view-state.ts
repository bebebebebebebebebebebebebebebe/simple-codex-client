import type {
  CodexAuthApiPendingLogin,
  CodexAuthApiState,
} from "./codex-auth-api";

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

type CodexAuthApiFailedState = Extract<
  CodexAuthApiState,
  { status: "auth_failed" }
>;

/**
 * Frontend 内でだけ pending login を保持できる認証失敗 state。
 */
export type CodexAuthFailedViewState = Omit<
  CodexAuthApiFailedState,
  "pendingLogin"
> & {
  pendingLogin: CodexAuthApiPendingLogin | null;
};

/**
 * Backend 認証状態に初回確認中を加えた frontend 専用 view state。
 */
export type CodexAuthViewState =
  | CodexAuthCheckingState
  | Exclude<CodexAuthApiState, CodexAuthApiFailedState>
  | CodexAuthFailedViewState;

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
 * 認証状態だけを見て Codex turn を開始できるか判定する。
 *
 * @param authState - frontend が保持している認証 view state。
 * @returns Codex App Server が認証なし実行を許可する状態も含め、実行可能なら `true`。
 */
export function isCodexAuthRunnable(authState: CodexAuthViewState): boolean {
  return (
    authState.status === "authenticated" ||
    authState.status === "auth_not_required"
  );
}

/**
 * Composer から新規 Codex turn を送信できるか判定する。
 *
 * @param authState - frontend が保持している認証 view state。
 * @param pendingAction - 認証カード上で進行中の操作。
 * @returns 認証状態が実行可能で、かつ認証操作中でなければ `true`。
 */
export function isCodexComposerSubmittable(
  authState: CodexAuthViewState,
  pendingAction: CodexAuthPendingAction,
): boolean {
  return isCodexAuthRunnable(authState) && pendingAction === null;
}

/**
 * Composer が送信できない理由をユーザーに見せる文言へ変換する。
 *
 * @param authState - frontend が保持している認証 view state。
 * @param pendingAction - 認証カード上で進行中の操作。
 * @returns 送信可能なら `null`、送信不可なら表示用の理由。
 */
export function getCodexComposerBlockedReason(
  authState: CodexAuthViewState,
  pendingAction: CodexAuthPendingAction,
): string | null {
  switch (pendingAction) {
    case "refresh":
      return "Codexの認証状態を確認中です。";
    case "start_login":
      return "ChatGPTログインを開始しています。";
    case "cancel_login":
      return "ChatGPTログインをキャンセルしています。";
    case "logout":
      return "Codexからログアウトしています。";
  }

  switch (authState.status) {
    case "authenticated":
    case "auth_not_required":
      return null;
    case "checking":
      return "Codexの認証状態を確認中です。";
    case "unauthenticated":
      return "Codexを利用するにはChatGPTログインが必要です。";
    case "authenticating":
      return "ログイン完了後に送信できます。";
    case "auth_failed":
      return "Codexの認証状態を確認できませんでした。";
  }
}

/**
 * Composer の placeholder に出す短い送信不可文言を返す。
 *
 * @param authState - frontend が保持している認証 view state。
 * @param pendingAction - 認証カード上で進行中の操作。
 * @returns 送信可能なら通常 placeholder、送信不可なら短い案内文。
 */
export function getCodexComposerPlaceholder(
  authState: CodexAuthViewState,
  pendingAction: CodexAuthPendingAction,
): string {
  if (isCodexComposerSubmittable(authState, pendingAction)) {
    return "Send a message...";
  }

  if (pendingAction) {
    return "認証操作の完了後に送信できます。";
  }

  return "利用するにはログインが必要です。";
}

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
  pendingLogin: CodexAuthApiPendingLogin | null = null,
): CodexAuthFailedViewState {
  return {
    ok: true,
    status: "auth_failed",
    account: null,
    requiresOpenaiAuth: null,
    pendingLogin,
    error:
      error instanceof Error
        ? error.message
        : typeof error === "string" && error.trim()
          ? error
          : fallback,
  };
}
