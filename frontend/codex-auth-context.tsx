import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  cancelCodexChatGptLogin,
  fetchCodexAuthStatus,
  logoutCodexAccount,
  startCodexChatGptLogin,
} from "./codex-auth-api";
import {
  checkingCodexAuthViewState,
  toCodexAuthFailedViewState,
  type CodexAuthPendingAction,
  type CodexAuthViewState,
} from "./codex-auth-view-state";

/**
 * ChatGPT browser login 完了確認の polling 間隔。
 */
export const CODEX_AUTH_LOGIN_POLL_INTERVAL_MS = 2_000;

/**
 * ChatGPT browser login 完了確認を自動継続する最大時間。
 */
export const CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS = 5 * 60 * 1_000;

/**
 * Codex 認証状態とカード操作を子 component へ公開する Context 値。
 */
export type CodexAuthContextValue = {
  authState: CodexAuthViewState;
  pendingAction: CodexAuthPendingAction;
  refreshAuthState: (options?: { refreshToken?: boolean }) => Promise<void>;
  startLogin: () => Promise<void>;
  cancelLogin: () => Promise<void>;
  logout: () => Promise<void>;
};

const CodexAuthContext = createContext<CodexAuthContextValue | null>(null);

type FetchCodexAuthStatus = typeof fetchCodexAuthStatus;

export type CodexAuthPollingRefreshResult =
  | { status: "skipped" }
  | { status: "refreshed"; state: CodexAuthViewState }
  | { status: "timed_out"; state: CodexAuthViewState };

/**
 * background polling が現在の認証状態で status refresh を実行できるか判定する。
 *
 * @param authState - frontend が保持している認証 view state。
 * @param pendingAction - 認証カード上で進行中の手動操作。
 * @returns login 待機中かつ手動操作中でなければ `true`。
 */
export function canPollCodexAuthStatus(
  authState: CodexAuthViewState,
  pendingAction: CodexAuthPendingAction,
): boolean {
  return authState.status === "authenticating" && pendingAction === null;
}

/**
 * ChatGPT browser login polling が上限時間を超えたか判定する。
 *
 * @param loginStartedAt - login 待機状態に入った時刻。
 * @param now - 判定時刻。
 * @param timeoutMs - polling の上限時間。
 * @returns 上限時間以上経過していれば `true`。
 */
export function hasCodexAuthPollingTimedOut(
  loginStartedAt: number,
  now: number,
  timeoutMs = CODEX_AUTH_LOGIN_POLL_TIMEOUT_MS,
): boolean {
  return now - loginStartedAt >= timeoutMs;
}

/**
 * timeout した pending login を保持したまま、表示用の失敗 state へ変換する。
 *
 * @param authState - timeout 直前の認証 view state。
 * @returns 再オープン link に使える pending login を保持した失敗 state。
 */
export function toCodexAuthPollingTimeoutState(
  authState: CodexAuthViewState,
): CodexAuthViewState {
  return toCodexAuthFailedViewState(
    "ChatGPTログインの確認が5分以内に完了しませんでした。認証状態を再確認するか、ログイン画面をもう一度開いてください。",
    undefined,
    authState.status === "authenticating" ? authState.pendingLogin : null,
  );
}

/**
 * interval と window focus の両方から使う background 認証再確認処理。
 *
 * @param options - 現在の認証状態、login 開始時刻、fetcher。
 * @returns 状態更新が必要な場合は次状態、不要な場合は skipped。
 */
export async function refreshCodexAuthStatusForPolling(options: {
  authState: CodexAuthViewState;
  pendingAction: CodexAuthPendingAction;
  loginStartedAt: number;
  now?: number;
  fetchStatus?: typeof fetchCodexAuthStatusWithFallback;
}): Promise<CodexAuthPollingRefreshResult> {
  if (!canPollCodexAuthStatus(options.authState, options.pendingAction)) {
    return { status: "skipped" };
  }

  if (
    hasCodexAuthPollingTimedOut(
      options.loginStartedAt,
      options.now ?? Date.now(),
    )
  ) {
    return {
      status: "timed_out",
      state: toCodexAuthPollingTimeoutState(options.authState),
    };
  }

  return {
    status: "refreshed",
    state: await (options.fetchStatus ?? fetchCodexAuthStatusWithFallback)({
      refreshToken: true,
    }),
  };
}

/**
 * 認証状態の通常確認が失敗した場合、token refresh 付きで一度だけ再確認する。
 *
 * @param options - 認証状態確認 API へ渡す refresh 指定。
 * @param fetchStatus - テストで差し替える認証状態 fetcher。
 * @returns fallback retry 後も含めた表示用の認証状態。
 */
export async function fetchCodexAuthStatusWithFallback(
  options: { refreshToken?: boolean } = {},
  fetchStatus: FetchCodexAuthStatus = fetchCodexAuthStatus,
): Promise<CodexAuthViewState> {
  try {
    const state = await fetchStatus(options);

    if (options.refreshToken || state.status !== "auth_failed") {
      return state;
    }

    return retryCodexAuthStatusWithRefresh(fetchStatus, state);
  } catch (error) {
    if (options.refreshToken) {
      return toCodexAuthFailedViewState(error);
    }

    return retryCodexAuthStatusWithRefresh(fetchStatus, error);
  }
}

/**
 * 通常確認に失敗した時だけ使う refresh fallback を error isolation 付きで実行する。
 */
async function retryCodexAuthStatusWithRefresh(
  fetchStatus: FetchCodexAuthStatus,
  initialFailure: unknown,
): Promise<CodexAuthViewState> {
  try {
    return await fetchStatus({ refreshToken: true });
  } catch (error) {
    return toCodexAuthFailedViewState(error, failureMessage(initialFailure));
  }
}

function failureMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "error" in error &&
    typeof error.error === "string" &&
    error.error.trim()
  ) {
    return error.error;
  }

  return error instanceof Error
    ? error.message
    : typeof error === "string" && error.trim()
      ? error
      : "Codex App Serverとの通信に失敗しました。";
}

/**
 * Codex 認証状態を取得し、認証カード操作とともに配下へ公開する。
 *
 * @param props - Provider 配下へ描画する React children。
 * @returns Codex 認証 Context Provider。
 */
export function CodexAuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<CodexAuthViewState>(
    checkingCodexAuthViewState,
  );
  const [pendingAction, setPendingAction] =
    useState<CodexAuthPendingAction>(null);
  const authStateRef = useRef<CodexAuthViewState>(authState);
  const pendingActionRef = useRef<CodexAuthPendingAction>(null);
  const authenticatingStartedAtRef = useRef<number | null>(null);
  const pollingRefreshInFlightRef = useRef(false);

  const setAuthStateAndRef = useCallback((nextState: CodexAuthViewState) => {
    authStateRef.current = nextState;
    setAuthState(nextState);
  }, []);

  const beginAction = useCallback(
    (action: Exclude<CodexAuthPendingAction, null>) => {
      if (pendingActionRef.current) return false;
      pendingActionRef.current = action;
      setPendingAction(action);
      return true;
    },
    [],
  );

  const finishAction = useCallback(() => {
    pendingActionRef.current = null;
    setPendingAction(null);
  }, []);

  const refreshAuthState = useCallback(
    async (options: { refreshToken?: boolean } = {}) => {
      if (!beginAction("refresh")) return;

      try {
        setAuthStateAndRef(await fetchCodexAuthStatusWithFallback(options));
      } catch (error) {
        setAuthStateAndRef(toCodexAuthFailedViewState(error));
      } finally {
        finishAction();
      }
    },
    [beginAction, finishAction, setAuthStateAndRef],
  );

  const startLogin = useCallback(async () => {
    if (!beginAction("start_login")) return;

    // popup blocker を避けるため、ユーザー操作と同じ tick で空タブを確保する。
    const loginWindow = window.open("about:blank", "_blank");

    try {
      const nextState = await startCodexChatGptLogin();
      setAuthStateAndRef(nextState);

      if (nextState.status === "authenticating") {
        if (loginWindow) {
          loginWindow.location.replace(nextState.pendingLogin.authUrl);
          loginWindow.opener = null;
        }
      } else {
        loginWindow?.close();
      }
    } catch (error) {
      loginWindow?.close();
      setAuthStateAndRef(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [beginAction, finishAction, setAuthStateAndRef]);

  const cancelLogin = useCallback(async () => {
    if (authState.status !== "authenticating") return;
    if (!beginAction("cancel_login")) return;

    try {
      setAuthStateAndRef(
        await cancelCodexChatGptLogin(authState.pendingLogin.loginId),
      );
    } catch (error) {
      setAuthStateAndRef(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [authState, beginAction, finishAction, setAuthStateAndRef]);

  const logout = useCallback(async () => {
    if (!beginAction("logout")) return;

    try {
      setAuthStateAndRef(await logoutCodexAccount());
    } catch (error) {
      setAuthStateAndRef(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [beginAction, finishAction, setAuthStateAndRef]);

  const refreshAuthStateInBackground = useCallback(async () => {
    if (pollingRefreshInFlightRef.current) return;

    if (!canPollCodexAuthStatus(authStateRef.current, pendingActionRef.current)) {
      return;
    }

    const loginStartedAt = authenticatingStartedAtRef.current ?? Date.now();
    authenticatingStartedAtRef.current = loginStartedAt;
    pollingRefreshInFlightRef.current = true;

    try {
      const result = await refreshCodexAuthStatusForPolling({
        authState: authStateRef.current,
        pendingAction: pendingActionRef.current,
        loginStartedAt,
      });

      if (
        result.status !== "skipped" &&
        canPollCodexAuthStatus(authStateRef.current, pendingActionRef.current)
      ) {
        setAuthStateAndRef(result.state);
      }
    } finally {
      pollingRefreshInFlightRef.current = false;
    }
  }, [setAuthStateAndRef]);

  useEffect(() => {
    void refreshAuthState();
  }, [refreshAuthState]);

  useEffect(() => {
    authStateRef.current = authState;

    if (authState.status === "authenticating") {
      authenticatingStartedAtRef.current ??= Date.now();
      return;
    }

    authenticatingStartedAtRef.current = null;
  }, [authState]);

  useEffect(() => {
    if (
      authState.status !== "authenticating" ||
      typeof window === "undefined"
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void refreshAuthStateInBackground();
    }, CODEX_AUTH_LOGIN_POLL_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [authState.status, refreshAuthStateInBackground]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleFocus = () => {
      void refreshAuthStateInBackground();
    };

    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [refreshAuthStateInBackground]);

  const value = useMemo<CodexAuthContextValue>(
    () => ({
      authState,
      pendingAction,
      refreshAuthState,
      startLogin,
      cancelLogin,
      logout,
    }),
    [
      authState,
      pendingAction,
      refreshAuthState,
      startLogin,
      cancelLogin,
      logout,
    ],
  );

  return (
    <CodexAuthContext.Provider value={value}>
      {children}
    </CodexAuthContext.Provider>
  );
}

/**
 * 配下 component から Codex 認証状態と操作を取得する。
 *
 * @returns 最寄りの `CodexAuthProvider` が公開する Context 値。
 * @throws `CodexAuthProvider` の外側で呼ばれた場合。
 */
export function useCodexAuth(): CodexAuthContextValue {
  const value = useContext(CodexAuthContext);
  if (!value) {
    throw new Error("useCodexAuth must be used within CodexAuthProvider");
  }
  return value;
}
