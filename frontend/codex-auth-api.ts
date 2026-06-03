/**
 * Frontend が扱う Codex account 情報。
 *
 * Backend の sample-client subset に将来 field が追加されても保持できる。
 */
export type CodexAuthApiAccount = Record<string, unknown>;

/**
 * ChatGPT browser login の再オープンや cancel に必要な情報。
 */
export type CodexAuthApiPendingLogin = {
  loginId: string;
  authUrl: string;
};

/**
 * Backend 認証 API が返す正規化済み認証状態。
 */
export type CodexAuthApiState =
  | {
      ok: true;
      status: "authenticated";
      account: CodexAuthApiAccount;
      requiresOpenaiAuth: boolean;
      pendingLogin: null;
      error: null;
    }
  | {
      ok: true;
      status: "auth_not_required";
      account: null;
      requiresOpenaiAuth: false;
      pendingLogin: null;
      error: null;
    }
  | {
      ok: true;
      status: "unauthenticated";
      account: null;
      requiresOpenaiAuth: true;
      pendingLogin: null;
      error: null;
    }
  | {
      ok: true;
      status: "authenticating";
      account: null;
      requiresOpenaiAuth: true;
      pendingLogin: CodexAuthApiPendingLogin;
      error: null;
    }
  | {
      ok: true;
      status: "auth_failed";
      account: null;
      requiresOpenaiAuth: null;
      pendingLogin: null;
      error: string;
    };

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null;
};

const isPendingLogin = (value: unknown): value is CodexAuthApiPendingLogin => {
  return (
    isRecord(value) &&
    typeof value.loginId === "string" &&
    value.loginId.length > 0 &&
    typeof value.authUrl === "string" &&
    value.authUrl.length > 0
  );
};

const readErrorMessage = (value: unknown, fallback: string): string => {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : fallback;
};

/**
 * 不明な JSON payload が Backend 認証 API の成功 response かを検証する。
 *
 * @param value - JSON parse 後の payload。
 * @returns status ごとの field 制約を満たした認証状態。
 * @throws payload が認証 API の成功 response ではない場合。
 */
export function parseCodexAuthApiState(value: unknown): CodexAuthApiState {
  if (!isRecord(value) || value.ok !== true) {
    throw new Error(readErrorMessage(value, "Invalid Codex auth API response"));
  }

  switch (value.status) {
    case "authenticated":
      if (
        !isRecord(value.account) ||
        typeof value.requiresOpenaiAuth !== "boolean" ||
        value.pendingLogin !== null ||
        value.error !== null
      ) {
        break;
      }
      return value as CodexAuthApiState;
    case "auth_not_required":
      if (
        value.account !== null ||
        value.requiresOpenaiAuth !== false ||
        value.pendingLogin !== null ||
        value.error !== null
      ) {
        break;
      }
      return value as CodexAuthApiState;
    case "unauthenticated":
      if (
        value.account !== null ||
        value.requiresOpenaiAuth !== true ||
        value.pendingLogin !== null ||
        value.error !== null
      ) {
        break;
      }
      return value as CodexAuthApiState;
    case "authenticating":
      if (
        value.account !== null ||
        value.requiresOpenaiAuth !== true ||
        !isPendingLogin(value.pendingLogin) ||
        value.error !== null
      ) {
        break;
      }
      return value as CodexAuthApiState;
    case "auth_failed":
      if (
        value.account !== null ||
        value.requiresOpenaiAuth !== null ||
        value.pendingLogin !== null ||
        typeof value.error !== "string"
      ) {
        break;
      }
      return value as CodexAuthApiState;
  }

  throw new Error("Invalid Codex auth API response");
}

const requestCodexAuthState = async (
  url: string,
  init: RequestInit | undefined,
  fallback: string,
): Promise<CodexAuthApiState> => {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(readErrorMessage(body, `${fallback}: ${response.status}`));
  }

  return parseCodexAuthApiState(body);
};

/**
 * 現在の Codex 認証状態を取得する。
 *
 * @param options - token refresh を明示的に要求する場合の option。
 * @returns Backend が返した正規化済み認証状態。
 * @throws HTTP request または response 検証に失敗した場合。
 */
export async function fetchCodexAuthStatus(
  options: { refreshToken?: boolean } = {},
): Promise<CodexAuthApiState> {
  const searchParams = new URLSearchParams();
  if (options.refreshToken) {
    searchParams.set("refreshToken", "true");
  }
  const query = searchParams.toString();

  return requestCodexAuthState(
    `/api/auth/status${query ? `?${query}` : ""}`,
    undefined,
    "Codex auth status request failed",
  );
}

/**
 * ChatGPT browser login を開始する。
 *
 * @returns browser login URL を含む認証状態。
 * @throws HTTP request または response 検証に失敗した場合。
 */
export async function startCodexChatGptLogin(): Promise<CodexAuthApiState> {
  return requestCodexAuthState(
    "/api/auth/login/chatgpt",
    { method: "POST" },
    "ChatGPT login request failed",
  );
}

/**
 * 進行中の ChatGPT browser login を取り消す。
 *
 * @param loginId - 取り消す browser login ID。
 * @returns cancel 後の認証状態。
 * @throws HTTP request または response 検証に失敗した場合。
 */
export async function cancelCodexChatGptLogin(
  loginId: string,
): Promise<CodexAuthApiState> {
  return requestCodexAuthState(
    "/api/auth/login/cancel",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ loginId }),
    },
    "ChatGPT login cancel failed",
  );
}

/**
 * Codex account から logout する。
 *
 * @returns logout 後の認証状態。
 * @throws HTTP request または response 検証に失敗した場合。
 */
export async function logoutCodexAccount(): Promise<CodexAuthApiState> {
  return requestCodexAuthState(
    "/api/auth/logout",
    { method: "POST" },
    "Codex logout failed",
  );
}
