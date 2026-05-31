import {
  RuntimeAdapterProvider,
  useAui,
  useAuiState,
  type ThreadHistoryAdapter,
} from "@assistant-ui/react";
import {
  useCallback,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import { listCodexThreadTurns } from "./codex-thread-api";
import {
  codexTurnsToHistoryRepository,
  prependHistoryRepository,
} from "./codex-thread-history-mapper";

type PaginationState = {
  nextCursor: string | null;
  backwardsCursor: string | null;
  isLoadingOlder: boolean;
  error: string | null;
};

const emptyPaginationState: PaginationState = {
  nextCursor: null,
  backwardsCursor: null,
  isLoadingOlder: false,
  error: null,
};

const paginationStates = new Map<string, PaginationState>();
const paginationListeners = new Map<string, Set<() => void>>();

const getPaginationState = (remoteId: string | undefined): PaginationState => {
  if (!remoteId) return emptyPaginationState;
  return paginationStates.get(remoteId) ?? emptyPaginationState;
};

const subscribePaginationState = (
  remoteId: string | undefined,
  listener: () => void,
): (() => void) => {
  if (!remoteId) return () => undefined;

  const listeners = paginationListeners.get(remoteId) ?? new Set();
  listeners.add(listener);
  paginationListeners.set(remoteId, listeners);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) paginationListeners.delete(remoteId);
  };
};

const updatePaginationState = (
  remoteId: string,
  update: Partial<PaginationState>,
): void => {
  paginationStates.set(remoteId, {
    ...getPaginationState(remoteId),
    ...update,
  });

  for (const listener of paginationListeners.get(remoteId) ?? []) {
    listener();
  }
};

const getErrorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

/**
 * 保存済み Codex thread の古い履歴を段階取得するための UI 状態。
 */
export type CodexThreadHistoryPagination = {
  /** さらに古い turn を取得できるか。 */
  hasOlder: boolean;
  /** 古い turn を取得中か。 */
  isLoadingOlder: boolean;
  /** 直前の追加取得で発生したエラー。 */
  error: string | null;
  /**
   * 次の古い turn page を取得して現在の assistant-ui repository へ prepend する。
   *
   * @returns 履歴を追加できた場合は true。それ以外は false。
   */
  loadOlder(): Promise<boolean>;
  /**
   * 失敗した古い turn page の取得を再試行する。
   *
   * @returns 履歴を追加できた場合は true。それ以外は false。
   */
  retry(): Promise<boolean>;
};

/**
 * active thread の古い Codex turn 履歴を段階取得する UI hook。
 *
 * @returns active thread の pagination 状態と追加取得操作。
 */
export function useCodexThreadHistoryPagination(): CodexThreadHistoryPagination {
  const aui = useAui();
  const remoteId = useAuiState((state) => state.threadListItem.remoteId);
  const subscribe = useCallback(
    (listener: () => void) => subscribePaginationState(remoteId, listener),
    [remoteId],
  );
  const getSnapshot = useCallback(
    () => getPaginationState(remoteId),
    [remoteId],
  );
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const loadOlder = useCallback(async (): Promise<boolean> => {
    if (!remoteId) return false;

    const currentState = getPaginationState(remoteId);
    if (!currentState.nextCursor || currentState.isLoadingOlder) return false;

    updatePaginationState(remoteId, { isLoadingOlder: true, error: null });

    try {
      const result = await listCodexThreadTurns(remoteId, {
        cursor: currentState.nextCursor,
        limit: 5,
        sortDirection: "desc",
        itemsView: "full",
      });

      if (aui.threadListItem().getState().remoteId !== remoteId) {
        updatePaginationState(remoteId, { isLoadingOlder: false });
        return false;
      }

      const older = codexTurnsToHistoryRepository(result.data);
      const current = aui.thread().export();
      aui.thread().import(prependHistoryRepository(older, current));

      updatePaginationState(remoteId, {
        nextCursor: result.nextCursor,
        backwardsCursor: result.backwardsCursor,
        isLoadingOlder: false,
        error: null,
      });
      return true;
    } catch (error) {
      updatePaginationState(remoteId, {
        isLoadingOlder: false,
        error: getErrorMessage(error),
      });
      return false;
    }
  }, [aui, remoteId]);

  return {
    hasOlder: state.nextCursor !== null,
    isLoadingOlder: state.isLoadingOlder,
    error: state.error,
    loadOlder,
    retry: loadOlder,
  };
}

/**
 * active remote thread ごとに Codex 保存履歴 adapter を注入する。
 *
 * Provider は assistant-ui の契約に従い、初回 commit から children を同期 render
 * する。履歴取得は adapter の load 内で行う。
 *
 * @param props provider 配下へ同期 render する children。
 * @returns 履歴 adapter を注入した provider。
 */
export function CodexThreadHistoryProvider({
  children,
}: PropsWithChildren) {
  const aui = useAui();
  const history = useMemo<ThreadHistoryAdapter>(
    () => ({
      async load() {
        const { remoteId } = aui.threadListItem().getState();
        if (!remoteId) return { messages: [] };

        const result = await listCodexThreadTurns(remoteId, {
          limit: 5,
          sortDirection: "desc",
          itemsView: "full",
        });

        updatePaginationState(remoteId, {
          nextCursor: result.nextCursor,
          backwardsCursor: result.backwardsCursor,
          isLoadingOlder: false,
          error: null,
        });

        return codexTurnsToHistoryRepository(result.data);
      },

      async append() {
        // 保存は /api/chat -> turn/start が担当する。独自保存は二重管理になる。
      },
    }),
    [aui],
  );
  const adapters = useMemo(() => ({ history }), [history]);

  return (
    <RuntimeAdapterProvider adapters={adapters}>
      {children}
    </RuntimeAdapterProvider>
  );
}
