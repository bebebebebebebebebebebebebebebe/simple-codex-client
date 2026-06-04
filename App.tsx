import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useRemoteThreadListRuntime,
  type ChatModelAdapter,
} from "@assistant-ui/react";
import { Thread } from "@/components/assistant-ui/thread";
import { Sidebar } from "@/components/chat/Sidebar";
import { CodexAuthProvider, useCodexAuth } from "@/frontend/codex-auth-context";
import {
  isCodexComposerSubmittable,
  type CodexAuthPendingAction,
  type CodexAuthViewState,
} from "@/frontend/codex-auth-view-state";
import { codexRemoteThreadListAdapter } from "@/frontend/codex-remote-thread-list-adapter";
import { parseCodexSseChunk } from "@/frontend/codex-sse-parser";
import { applyCodexUiEvent } from "@/frontend/codex-turn-reducer";
import { createInitialCodexTurnState } from "@/frontend/codex-turn-state";
import { markCodexTurnInterrupted } from "@/frontend/codex-turn-interrupt";
import { toAssistantRunResult } from "@/frontend/to-assistant-parts";
import { interruptCurrentTurn } from "@/frontend/turn-interrupt-api";
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const demoModel: ChatModelAdapter = {
  async *run({ messages, abortSignal }) {
    const lastMessage = messages.at(-1);
    const textPart = lastMessage?.content.find((part) => part.type === "text");
    const input = textPart?.type === "text" ? textPart.text : "";
    const response = `${input || "empty message"}`;

    let accumulated = "";
    for (const word of response.split(" ")) {
      if (abortSignal.aborted) return;
      accumulated += word + " ";
      yield { content: [{ type: "text", text: accumulated }] };
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  },
};

type CreateCodexModelOptions = {
  getAuthState: () => CodexAuthViewState;
  getPendingAction: () => CodexAuthPendingAction;
  refreshAuthState: (options?: { refreshToken?: boolean }) => Promise<void>;
};

/**
 * Codex 実行前に frontend の認証状態を確認する model adapter を作る。
 *
 * @param options - Context 由来の認証状態 getter と再確認 callback。
 * @returns assistant-ui の local runtime へ渡す Codex model adapter。
 */
function createCodexModel(options: CreateCodexModelOptions): ChatModelAdapter {
  return {
    async *run({ messages, abortSignal, unstable_threadId }) {
      if (
        !isCodexComposerSubmittable(
          options.getAuthState(),
          options.getPendingAction(),
        )
      ) {
        void options
          .refreshAuthState({ refreshToken: true })
          .catch(() => undefined);
        return;
      }

      const lastMessage = messages.at(-1);
      const textPart = lastMessage?.content.find(
        (part) => part.type === "text",
      );
      const input = textPart?.type === "text" ? textPart.text : "";

      if (!input) {
        yield {
          content: [{ type: "text", text: "入力が空です。" }],
        };
        return;
      }

      let buffer = "";
      let state = createInitialCodexTurnState();

      const onAbort = () => {
        void interruptCurrentTurn().catch(() => undefined);
      };

      abortSignal.addEventListener("abort", onAbort, { once: true });

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            message: input,
            threadId: unstable_threadId ?? null,
          }),
          signal: abortSignal,
        });

        if (!response.ok || !response.body) {
          if (response.status === 401 || response.status === 409) {
            void options
              .refreshAuthState({ refreshToken: true })
              .catch(() => undefined);
            return;
          }

          yield {
            content: [
              {
                type: "text",
                text: `Codex API request failed: ${response.status}`,
              },
            ],
          };
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          if (abortSignal.aborted) {
            state = markCodexTurnInterrupted(state);
            yield toAssistantRunResult(state);
            return;
          }

          const { value, done } = await reader.read();
          if (done) {
            if (buffer) {
              const parsed = parseCodexSseChunk(buffer, "\n\n");
              buffer = parsed.buffer;

              for (const payload of parsed.events) {
                state = applyCodexUiEvent(state, payload);
                yield toAssistantRunResult(state);

                if (
                  payload.type === "turn.completed" ||
                  payload.type === "error"
                ) {
                  return;
                }
              }
            }
            break;
          }

          const parsed = parseCodexSseChunk(
            buffer,
            decoder.decode(value, { stream: true }),
          );
          buffer = parsed.buffer;

          for (const payload of parsed.events) {
            state = applyCodexUiEvent(state, payload);
            yield toAssistantRunResult(state);

            if (
              payload.type === "turn.completed" ||
              payload.type === "error"
            ) {
              return;
            }
          }
        }
      } catch (error) {
        if (abortSignal.aborted) {
          state = markCodexTurnInterrupted(state);
          yield toAssistantRunResult(state);
          return;
        }
        throw error;
      } finally {
        abortSignal.removeEventListener("abort", onAbort);
      }
    },
  };
}

function ChatRoute() {
  return (
    <CodexAuthProvider>
      <CodexChatRouteContent />
    </CodexAuthProvider>
  );
}

function CodexChatRouteContent() {
  const { authState, pendingAction, refreshAuthState } = useCodexAuth();
  const authStateRef = useRef<CodexAuthViewState>(authState);
  const pendingActionRef = useRef<CodexAuthPendingAction>(pendingAction);

  useEffect(() => {
    authStateRef.current = authState;
  }, [authState]);

  useEffect(() => {
    pendingActionRef.current = pendingAction;
  }, [pendingAction]);

  const codexModel = useMemo(
    () =>
      createCodexModel({
        getAuthState: () => authStateRef.current,
        getPendingAction: () => pendingActionRef.current,
        refreshAuthState,
      }),
    [refreshAuthState],
  );
  const runtime = useRemoteThreadListRuntime({
    runtimeHook: () => useLocalRuntime(codexModel),
    adapter: codexRemoteThreadListAdapter,
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <main className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden">
        <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} />
        <section
          className="h-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border bg-background text-foreground shadow-sm"
          aria-label="Assistant chat"
        >
          <Thread />
        </section>
      </main>
    </AssistantRuntimeProvider>
  );
}

function RootLayout() {
  return (
    <div className="grid h-dvh min-h-0 w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background text-foreground">
      <header className="flex shrink-0 gap-3 border-b bg-background/95 px-4 py-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:flex-row sm:items-center justify-between sm:px-6">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Simple Codex Client
          </h1>
        </div>
        <span className="w-fit rounded-md border bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
          Local runtime
        </span>
      </header>
      <Outlet />
    </div>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: ChatRoute,
});

const routeTree = rootRoute.addChildren([indexRoute]);

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return <RouterProvider router={router} />;
}
