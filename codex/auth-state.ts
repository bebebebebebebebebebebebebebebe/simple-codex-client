import type {
  AccountReadResponse,
  ChatGptLoginStartResponse,
  CodexAccount,
} from "./types";

/**
 * Session が保持する ChatGPT browser login の再利用可能な情報。
 */
export type PendingChatGptLogin = Pick<
  ChatGptLoginStartResponse,
  "loginId" | "authUrl"
>;

/**
 * Web session が公開する正規化済み Codex 認証状態。
 */
export type CodexAuthState =
  | {
      status: "authenticated";
      account: CodexAccount;
      requiresOpenaiAuth: boolean;
      pendingLogin: null;
    }
  | {
      status: "auth_not_required";
      account: null;
      requiresOpenaiAuth: false;
      pendingLogin: null;
    }
  | {
      status: "unauthenticated";
      account: null;
      requiresOpenaiAuth: true;
      pendingLogin: null;
    }
  | {
      status: "authenticating";
      account: null;
      requiresOpenaiAuth: true;
      pendingLogin: PendingChatGptLogin;
    }
  | {
      status: "auth_failed";
      account: null;
      requiresOpenaiAuth: null;
      pendingLogin: null;
      error: string;
    };

/**
 * `account/read` response を UI や guard が扱いやすい認証状態へ正規化する。
 *
 * account が返された場合は `requiresOpenaiAuth` より account を優先する。
 *
 * @param response - Codex App Server の `account/read` response。
 * @returns account と認証要否から判定した認証状態。
 */
export const normalizeAccountReadResponse = (
  response: AccountReadResponse,
): CodexAuthState => {
  if (response.account) {
    return {
      status: "authenticated",
      account: response.account,
      requiresOpenaiAuth: response.requiresOpenaiAuth,
      pendingLogin: null,
    };
  }

  if (!response.requiresOpenaiAuth) {
    return {
      status: "auth_not_required",
      account: null,
      requiresOpenaiAuth: false,
      pendingLogin: null,
    };
  }

  return {
    status: "unauthenticated",
    account: null,
    requiresOpenaiAuth: true,
    pendingLogin: null,
  };
};

/**
 * ChatGPT browser login response を login 進行中の認証状態へ変換する。
 *
 * @param login - `account/login/start` が返した browser login 情報。
 * @returns browser login の再オープンや cancel に必要な情報を持つ認証状態。
 */
export const toAuthenticatingAuthState = (
  login: PendingChatGptLogin,
): CodexAuthState => ({
  status: "authenticating",
  account: null,
  requiresOpenaiAuth: true,
  pendingLogin: {
    loginId: login.loginId,
    authUrl: login.authUrl,
  },
});

/**
 * 不明な例外を表示可能な認証失敗状態へ変換する。
 *
 * @param error - RPC または session 操作で発生した例外。
 * @param fallback - 例外から message を取得できない場合の表示文言。
 * @returns 表示用 message を持つ認証失敗状態。
 */
export const toAuthFailedState = (
  error: unknown,
  fallback = "Failed to read Codex authentication state",
): CodexAuthState => ({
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
});

/**
 * 認証状態が turn 開始を許可するかを判定する。
 *
 * @param state - 判定対象の正規化済み認証状態。
 * @returns account が利用可能、または OpenAI auth 不要なら `true`。
 */
export const canStartCodexTurn = (state: CodexAuthState): boolean => {
  return (
    state.status === "authenticated" || state.status === "auth_not_required"
  );
};
