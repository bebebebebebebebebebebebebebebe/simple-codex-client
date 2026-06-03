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
  const pendingActionRef = useRef<CodexAuthPendingAction>(null);

  const beginAction = useCallback((action: Exclude<CodexAuthPendingAction, null>) => {
    if (pendingActionRef.current) return false;
    pendingActionRef.current = action;
    setPendingAction(action);
    return true;
  }, []);

  const finishAction = useCallback(() => {
    pendingActionRef.current = null;
    setPendingAction(null);
  }, []);

  const refreshAuthState = useCallback(
    async (options: { refreshToken?: boolean } = {}) => {
      if (!beginAction("refresh")) return;

      try {
        setAuthState(await fetchCodexAuthStatus(options));
      } catch (error) {
        setAuthState(toCodexAuthFailedViewState(error));
      } finally {
        finishAction();
      }
    },
    [beginAction, finishAction],
  );

  const startLogin = useCallback(async () => {
    if (!beginAction("start_login")) return;

    // popup blocker を避けるため、ユーザー操作と同じ tick で空タブを確保する。
    const loginWindow = window.open("about:blank", "_blank");

    try {
      const nextState = await startCodexChatGptLogin();
      setAuthState(nextState);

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
      setAuthState(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [beginAction, finishAction]);

  const cancelLogin = useCallback(async () => {
    if (authState.status !== "authenticating") return;
    if (!beginAction("cancel_login")) return;

    try {
      setAuthState(
        await cancelCodexChatGptLogin(authState.pendingLogin.loginId),
      );
    } catch (error) {
      setAuthState(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [authState, beginAction, finishAction]);

  const logout = useCallback(async () => {
    if (!beginAction("logout")) return;

    try {
      setAuthState(await logoutCodexAccount());
    } catch (error) {
      setAuthState(toCodexAuthFailedViewState(error));
    } finally {
      finishAction();
    }
  }, [beginAction, finishAction]);

  useEffect(() => {
    void refreshAuthState();
  }, [refreshAuthState]);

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
