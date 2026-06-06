import { Button } from "@/components/ui/button";
import { useCodexAuth } from "@/frontend/codex-auth-context";
import { cn } from "@/lib/utils";
import {
  ExternalLinkIcon,
  Loader2Icon,
  RefreshCwIcon,
  ShieldAlertIcon,
} from "lucide-react";
import type { ReactNode } from "react";

/**
 * Codex 認証状態を Composer 直上に表示し、解決可能な操作を提供する。
 *
 * @returns 認証済みまたは認証不要なら `null`、それ以外は認証カード。
 */
export function CodexAuthCard() {
  const {
    authState,
    pendingAction,
    refreshAuthState,
    startLogin,
    cancelLogin,
  } = useCodexAuth();
  const isPending = pendingAction !== null;

  if (
    authState.status === "authenticated" ||
    authState.status === "auth_not_required"
  ) {
    return null;
  }

  if (authState.status === "checking") {
    return (
      <AuthCardFrame title="Codex接続状態を確認中です" busy>
        <p className="text-sm text-muted-foreground">
          Codex App Serverの認証状態を確認しています。
        </p>
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" />
          確認中
        </div>
      </AuthCardFrame>
    );
  }

  if (authState.status === "unauthenticated") {
    return (
      <AuthCardFrame title="Codexを利用するにはChatGPTログインが必要です">
        <p className="text-sm text-muted-foreground">
          このUIはローカルのCodex App Server経由でCodexを実行します。
          続行するには、ブラウザでChatGPTへのログインを完了してください。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={isPending}
            onClick={() => void startLogin()}
          >
            <ExternalLinkIcon className="size-4" />
            ChatGPTでログイン
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => void refreshAuthState({ refreshToken: true })}
          >
            <RefreshCwIcon className="size-4" />
            認証状態を再確認
          </Button>
        </div>
      </AuthCardFrame>
    );
  }

  if (authState.status === "authenticating") {
    return (
      <AuthCardFrame title="ChatGPTログインを待機中です" busy={isPending}>
        <p className="text-sm text-muted-foreground">
          開いたブラウザ画面でログインを完了してください。
          完了後、この画面に自動反映されます。反映されない場合は手動で再確認できます。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild>
            <a
              href={authState.pendingLogin.authUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLinkIcon className="size-4" />
              ログイン画面をもう一度開く
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => void refreshAuthState({ refreshToken: true })}
          >
            <RefreshCwIcon className="size-4" />
            認証状態を再確認
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={isPending}
            onClick={() => void cancelLogin()}
          >
            キャンセル
          </Button>
        </div>
      </AuthCardFrame>
    );
  }

  return (
    <AuthCardFrame
      title="Codexの認証状態を確認できませんでした"
      tone="danger"
      busy={isPending}
    >
      <p className="text-sm text-muted-foreground">
        Codex App Server の認証状態確認に失敗しました。backend が起動していることと
        <code className="mx-1 rounded bg-muted px-1 py-0.5 text-xs">
          /api/auth/status
        </code>
        の応答を確認してください。
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        詳細: {authState.error}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Vite UI だけを起動している場合は、別 terminal で
        <code className="mx-1 rounded bg-muted px-1 py-0.5">
          PORT=3000 bun run server
        </code>
        も起動してください。
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {authState.pendingLogin && (
          <Button asChild>
            <a
              href={authState.pendingLogin.authUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLinkIcon className="size-4" />
              ログイン画面をもう一度開く
            </a>
          </Button>
        )}
        <Button
          type="button"
          disabled={isPending}
          onClick={() => void refreshAuthState({ refreshToken: true })}
        >
          <RefreshCwIcon className="size-4" />
          再試行
        </Button>
      </div>
    </AuthCardFrame>
  );
}

/**
 * 認証カード共通の枠と live-region 属性を適用する。
 */
function AuthCardFrame({
  title,
  children,
  tone = "default",
  busy = false,
}: {
  title: string;
  children: ReactNode;
  tone?: "default" | "danger";
  busy?: boolean;
}) {
  return (
    <section
      role={tone === "danger" ? "alert" : "status"}
      aria-busy={busy}
      className={cn(
        "rounded-2xl border bg-card p-4 text-card-foreground shadow-sm",
        tone === "danger" && "border-destructive/40 bg-destructive/5",
      )}
    >
      <div className="flex items-center gap-2">
        <ShieldAlertIcon
          className={cn(
            "size-4 shrink-0 text-muted-foreground",
            tone === "danger" && "text-destructive",
          )}
        />
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}
