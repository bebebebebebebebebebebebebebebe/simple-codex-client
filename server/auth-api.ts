import type { CodexAuthState } from "../codex/auth-state";

/**
 * active turn 実行中の logout を拒否した場合の session error message。
 */
export const logoutActiveTurnConflictMessage =
  "cannot log out while a turn is active";

/**
 * 認証 API が正常に返す共通 wire response。
 */
export type AuthApiSuccessResponse = {
  ok: true;
  status: CodexAuthState["status"];
  account: CodexAuthState["account"];
  requiresOpenaiAuth: CodexAuthState["requiresOpenaiAuth"];
  pendingLogin: CodexAuthState["pendingLogin"];
  error: string | null;
};

/**
 * 認証 API request 自体を処理できなかった場合の wire response。
 */
export type AuthApiErrorResponse = {
  ok: false;
  error: string;
};

/**
 * Session の認証状態を HTTP API 共通の wire response へ変換する。
 *
 * @param authState - Session が返した正規化済み認証状態。
 * @returns frontend が状態分岐に使える共通 response payload。
 */
export function serializeAuthState(
  authState: CodexAuthState,
): AuthApiSuccessResponse {
  return {
    ok: true,
    status: authState.status,
    account: authState.account,
    requiresOpenaiAuth: authState.requiresOpenaiAuth,
    pendingLogin: authState.pendingLogin,
    error: authState.status === "auth_failed" ? authState.error : null,
  };
}

/**
 * Session の認証状態を JSON response として返す。
 *
 * @param authState - Session が返した正規化済み認証状態。
 * @returns HTTP 200 の認証状態 response。
 */
export function authStateResponse(authState: CodexAuthState): Response {
  return Response.json(serializeAuthState(authState));
}

/**
 * 認証 API request の失敗を JSON response として返す。
 *
 * @param error - route handler または validation で発生したエラー。
 * @param status - frontend へ返す HTTP status。
 * @returns `{ ok: false, error }` 形式の JSON response。
 */
export function authApiErrorResponse(
  error: unknown,
  status = 500,
): Response {
  const message = error instanceof Error ? error.message : String(error);
  return Response.json({ ok: false, error: message }, { status });
}

/**
 * Logout request の失敗を競合または内部エラーへ分類する。
 *
 * @param error - logout route handler で発生したエラー。
 * @returns active turn 中の競合は HTTP 409、それ以外は HTTP 500 の response。
 */
export function authLogoutApiErrorResponse(error: unknown): Response {
  const message = error instanceof Error ? error.message : String(error);
  const status = message === logoutActiveTurnConflictMessage ? 409 : 500;
  return authApiErrorResponse(message, status);
}

/**
 * Status API の query params から token refresh 指定を読み取る。
 *
 * @param searchParams - Status API request の query params。
 * @returns `refreshToken=true` が厳密に指定された場合だけ `true`。
 */
export function parseAuthRefreshToken(
  searchParams: URLSearchParams,
): boolean {
  return searchParams.get("refreshToken") === "true";
}

/**
 * Login cancel request body から trim 済み login ID を読み取る。
 *
 * @param body - JSON parse 後の request body。
 * @returns 有効な login ID。不正または空文字の場合は `null`。
 */
export function parseChatGptLoginId(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;

  const loginId = Reflect.get(body, "loginId");
  if (typeof loginId !== "string") return null;

  return loginId.trim() || null;
}
