import {
  ComposerAddAttachment,
  ComposerAttachments,
  UserMessageAttachments,
} from "@/components/assistant-ui/attachment";
import { ApprovalCard } from "@/components/codex-ui/approval-card";
import { CodexAuthCard } from "@/components/codex-ui/auth-card";
import { DiffSummaryCard } from "@/components/codex-ui/diff-summary-card";
import { MarkdownText } from "@/components/assistant-ui/markdown-text";
import { PlanCard } from "@/components/codex-ui/plan-card";
import { RunStatusBar } from "@/components/codex-ui/run-status-bar";
import {
  Reasoning,
  ReasoningContent,
  ReasoningRoot,
  ReasoningText,
  ReasoningTrigger,
} from "@/components/assistant-ui/reasoning";
import {
  ToolGroupContent,
  ToolGroupRoot,
  ToolGroupTrigger,
} from "@/components/assistant-ui/tool-group";
import { ToolFallback } from "@/components/assistant-ui/tool-fallback";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";
import {
  captureThreadHistoryScrollAnchor,
  restoreThreadHistoryScrollAnchor,
} from "@/components/assistant-ui/thread-history-scroll-anchor";
import { Button } from "@/components/ui/button";
import {
  CODEX_PART_LABELS,
  CODEX_PART_TOOL_NAMES,
  CODEX_REASONING_PREFIXES,
} from "@/frontend/codex-part-names";
import {
  resolveApprovalForMessage,
  resolveRunStatusForMessage,
} from "@/frontend/message-cancel-overrides";
import type { RunStatusViewModel } from "@/frontend/derive-run-status";
import { useCodexAuth } from "@/frontend/codex-auth-context";
import {
  getCodexComposerBlockedReason,
  getCodexComposerPlaceholder,
  isCodexComposerSubmittable,
} from "@/frontend/codex-auth-view-state";
import { useCodexThreadHistoryPagination } from "@/frontend/codex-thread-history-adapter";
import type { ApprovalState } from "@/frontend/codex-turn-state";
import { cn } from "@/lib/utils";
import {
  ActionBarMorePrimitive,
  ActionBarPrimitive,
  AuiIf,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  getMcpAppFromToolPart,
  MessagePrimitive,
  SuggestionPrimitive,
  ThreadPrimitive,
  useAuiState,
} from "@assistant-ui/react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RefreshCwIcon,
  SquareIcon,
} from "lucide-react";
import { useEffect, useRef, type FC } from "react";

export const Thread: FC = () => {
  return (
    <ThreadPrimitive.Root
      className="aui-root aui-thread-root @container flex h-full flex-col bg-background"
      style={{
        ["--thread-max-width" as string]: "44rem",
        ["--composer-radius" as string]: "24px",
        ["--composer-padding" as string]: "10px",
      }}
    >
      <ThreadPrimitive.Viewport
        turnAnchor="top"
        data-slot="aui_thread-viewport"
        className="relative flex flex-1 flex-col overflow-x-hidden overflow-y-scroll scroll-smooth"
      >
        <div className="mx-auto flex w-full max-w-(--thread-max-width) flex-1 flex-col px-4 pt-4">
          <AuiIf condition={(s) => s.thread.isEmpty}>
            <ThreadWelcome />
          </AuiIf>

          <ThreadHistoryLoadMore />

          <div
            data-slot="aui_message-group"
            className="mb-28 flex flex-col gap-y-8 empty:hidden"
          >
            <ThreadPrimitive.Messages>
              {() => <ThreadMessage />}
            </ThreadPrimitive.Messages>
          </div>

          <ThreadPrimitive.ViewportFooter className="aui-thread-viewport-footer sticky bottom-0 mt-auto flex flex-col gap-4 overflow-visible rounded-t-(--composer-radius) bg-background pb-4 md:pb-6">
            <ThreadScrollToBottom />
            <CodexAuthCard />
            <Composer />
          </ThreadPrimitive.ViewportFooter>
        </div>
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
  );
};

const ThreadHistoryLoadMore: FC = () => {
  const { error, hasOlder, isLoadingOlder, loadOlder, retry } =
    useCodexThreadHistoryPagination();
  const isRunning = useAuiState((state) => state.thread.isRunning);
  const remoteId = useAuiState((state) => state.threadListItem.remoteId);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cleanupScrollAnchorRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupScrollAnchorRef.current?.();
      cleanupScrollAnchorRef.current = null;
    };
  }, [remoteId]);

  if (!hasOlder && !error) return null;

  const handleLoadOlder = async () => {
    cleanupScrollAnchorRef.current?.();
    cleanupScrollAnchorRef.current = null;

    const viewport = buttonRef.current?.closest<HTMLElement>(
      '[data-slot="aui_thread-viewport"]',
    );
    const scrollAnchor = viewport
      ? captureThreadHistoryScrollAnchor(viewport)
      : null;
    const loaded = await (error ? retry() : loadOlder());

    if (!loaded || !scrollAnchor) return;

    cleanupScrollAnchorRef.current =
      restoreThreadHistoryScrollAnchor(scrollAnchor);
  };

  return (
    <div className="mb-4 flex flex-col items-center gap-2">
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="sm"
        disabled={isRunning || isLoadingOlder}
        onClick={() => void handleLoadOlder()}
        className="cursor-pointer text-xs disabled:cursor-not-allowed"
      >
        <RefreshCwIcon
          className={cn("size-3.5", isLoadingOlder && "animate-spin")}
        />
        {isLoadingOlder
          ? "過去の履歴を読み込み中"
          : error
            ? "過去の履歴を再読み込み"
            : "過去の履歴をさらに読み込む"}
      </Button>
      {error && (
        <p role="alert" className="text-center text-xs text-destructive">
          過去の履歴を取得できませんでした: {error}
        </p>
      )}
    </div>
  );
};

const ThreadMessage: FC = () => {
  const role = useAuiState((s) => s.message.role);
  const isEditing = useAuiState((s) => s.message.composer.isEditing);

  if (isEditing) return <EditComposer />;
  if (role === "user") return <UserMessage />;
  return <AssistantMessage />;
};

const ThreadScrollToBottom: FC = () => {
  return (
    <ThreadPrimitive.ScrollToBottom asChild>
      <TooltipIconButton
        tooltip="Scroll to bottom"
        variant="outline"
        className="aui-thread-scroll-to-bottom absolute -top-12 z-10 self-center rounded-full p-4 disabled:invisible dark:border-border dark:bg-background dark:hover:bg-accent"
      >
        <ArrowDownIcon />
      </TooltipIconButton>
    </ThreadPrimitive.ScrollToBottom>
  );
};

const ThreadWelcome: FC = () => {
  return (
    <div className="aui-thread-welcome-root my-auto flex grow flex-col">
      <div className="aui-thread-welcome-center flex w-full grow flex-col items-center justify-center">
        <div className="aui-thread-welcome-message flex size-full flex-col justify-center px-4">
          <h1 className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both font-semibold text-2xl duration-200">
            Hello there!
          </h1>
          <p className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both text-muted-foreground text-xl delay-75 duration-200">
            How can I help you today?
          </p>
        </div>
      </div>
      <ThreadSuggestions />
    </div>
  );
};

const ThreadSuggestions: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestions grid w-full @md:grid-cols-2 gap-2 pb-4">
      <ThreadPrimitive.Suggestions>
        {() => <ThreadSuggestionItem />}
      </ThreadPrimitive.Suggestions>
    </div>
  );
};

const ThreadSuggestionItem: FC = () => {
  const { authState, pendingAction } = useCodexAuth();
  const canSubmit = isCodexComposerSubmittable(authState, pendingAction);
  const blockedReason = getCodexComposerBlockedReason(
    authState,
    pendingAction,
  );

  return (
    <div className="aui-thread-welcome-suggestion-display fade-in slide-in-from-bottom-2 @md:nth-[n+3]:block nth-[n+3]:hidden animate-in fill-mode-both duration-200">
      <SuggestionPrimitive.Trigger send asChild>
        <Button
          variant="ghost"
          disabled={!canSubmit}
          title={!canSubmit ? blockedReason ?? "送信できません" : undefined}
          aria-disabled={!canSubmit}
          className="aui-thread-welcome-suggestion h-auto w-full @md:flex-col flex-wrap items-start justify-start gap-1 rounded-3xl border bg-background px-4 py-3 text-start text-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SuggestionPrimitive.Title className="aui-thread-welcome-suggestion-text-1 font-medium" />
          <SuggestionPrimitive.Description className="aui-thread-welcome-suggestion-text-2 text-muted-foreground empty:hidden" />
        </Button>
      </SuggestionPrimitive.Trigger>
    </div>
  );
};

const Composer: FC = () => {
  const { authState, pendingAction } = useCodexAuth();
  const canSubmit = isCodexComposerSubmittable(authState, pendingAction);
  const blockedReason = getCodexComposerBlockedReason(
    authState,
    pendingAction,
  );
  const placeholder = getCodexComposerPlaceholder(authState, pendingAction);
  const blockedReasonId = "codex-composer-blocked-reason";

  return (
    <ComposerPrimitive.Root
      className="aui-composer-root relative flex w-full flex-col"
      aria-disabled={!canSubmit}
      data-codex-auth-blocked={!canSubmit}
      onSubmit={(event) => {
        if (!canSubmit) {
          event.preventDefault();
        }
      }}
    >
      <ComposerPrimitive.AttachmentDropzone asChild>
        <div
          data-slot="aui_composer-shell"
          className={cn(
            "flex w-full flex-col gap-2 rounded-(--composer-radius) border bg-background p-(--composer-padding) transition-shadow focus-within:border-ring/75 focus-within:ring-2 focus-within:ring-ring/20 data-[dragging=true]:border-ring data-[dragging=true]:border-dashed data-[dragging=true]:bg-accent/50",
            !canSubmit && "opacity-70",
          )}
        >
          <ComposerAttachments />
          <ComposerPrimitive.Input
            placeholder={placeholder}
            disabled={!canSubmit}
            submitMode={canSubmit ? "enter" : "none"}
            className="aui-composer-input max-h-32 min-h-10 w-full resize-none bg-transparent px-1.75 py-1 text-sm outline-none placeholder:text-muted-foreground/80 disabled:cursor-not-allowed"
            rows={1}
            autoFocus={canSubmit}
            aria-label="Message input"
            aria-describedby={!canSubmit ? blockedReasonId : undefined}
          />
          {!canSubmit && blockedReason && (
            <span
              id={blockedReasonId}
              className="sr-only"
            >
              {blockedReason}
            </span>
          )}
          <ComposerAction canSubmit={canSubmit} blockedReason={blockedReason} />
        </div>
      </ComposerPrimitive.AttachmentDropzone>
    </ComposerPrimitive.Root>
  );
};

const ComposerAction: FC<{
  canSubmit: boolean;
  blockedReason: string | null;
}> = ({ canSubmit, blockedReason }) => {
  return (
    <div className="aui-composer-action-wrapper relative flex items-center justify-between">
      <ComposerAddAttachment />
      <AuiIf condition={(s) => !s.thread.isRunning}>
        <ComposerPrimitive.Send asChild>
          <TooltipIconButton
            tooltip={canSubmit ? "送信" : blockedReason ?? "送信できません"}
            side="bottom"
            type="button"
            variant="default"
            size="icon"
            disabled={!canSubmit}
            className="aui-composer-send size-8 rounded-full disabled:cursor-not-allowed"
            aria-label={canSubmit ? "送信" : blockedReason ?? "送信できません"}
          >
            <ArrowUpIcon className="aui-composer-send-icon size-4" />
          </TooltipIconButton>
        </ComposerPrimitive.Send>
      </AuiIf>
      <AuiIf condition={(s) => s.thread.isRunning}>
        <ComposerPrimitive.Cancel asChild>
          <Button
            type="button"
            variant="default"
            size="icon"
            className="aui-composer-cancel size-8 rounded-full"
            aria-label="AIの作業を中断"
          >
            <SquareIcon className="aui-composer-cancel-icon size-3 fill-current" />
          </Button>
        </ComposerPrimitive.Cancel>
      </AuiIf>
    </div>
  );
};

const MessageError: FC = () => {
  return (
    <MessagePrimitive.Error>
      <ErrorPrimitive.Root className="aui-message-error-root mt-2 rounded-md border border-destructive bg-destructive/10 p-3 text-destructive text-sm dark:bg-destructive/5 dark:text-red-200">
        <ErrorPrimitive.Message className="aui-message-error-message line-clamp-2" />
      </ErrorPrimitive.Root>
    </MessagePrimitive.Error>
  );
};

const AssistantMessage: FC = () => {
  // reserves space for action bar and compensates with `-mb` for consistent msg spacing
  // keeps hovered action bar from shifting layout (autohide doesn't support absolute positioning well)
  // for pt-[n] use -mb-[n + 6] & min-h-[n + 6] to preserve compensation
  const ACTION_BAR_PT = "pt-1.5";
  const ACTION_BAR_HEIGHT = `-mb-7.5 min-h-7.5 ${ACTION_BAR_PT}`;
  const messageStatus = useAuiState((s) => s.message.status);

  return (
    <MessagePrimitive.Root
      data-slot="aui_assistant-message-root"
      data-role="assistant"
      className="fade-in slide-in-from-bottom-1 relative animate-in duration-150 [contain-intrinsic-size:auto_300px] [content-visibility:auto]"
    >
      <div
        data-slot="aui_assistant-message-content"
        className="wrap-break-word px-2 text-foreground leading-relaxed"
      >
        <MessagePrimitive.GroupedParts
          groupBy={(part) => {
            if (part.type === "reasoning") {
              if (part.text.startsWith(CODEX_REASONING_PREFIXES.commentary)) {
                return ["group-progress", "group-commentary"];
              }
              return ["group-progress", "group-reasoning-summary"];
            }
            if (part.type === "tool-call") {
              if (getMcpAppFromToolPart(part)) return null;
              if (part.toolName === CODEX_PART_TOOL_NAMES.runStatus) {
                return ["group-run-status"];
              }
              if (part.toolName === CODEX_PART_TOOL_NAMES.approval) {
                return ["group-approval"];
              }
              if (part.toolName === CODEX_PART_TOOL_NAMES.plan) {
                return ["group-progress", "group-plan"];
              }
              if (part.toolName === CODEX_PART_TOOL_NAMES.diff) {
                return ["group-diff"];
              }
              return ["group-tools"];
            }
            return null;
          }}
        >
          {({ part, children }) => {
            switch (part.type) {
              case "group-run-status":
                return <div data-slot="aui_codex-run-status">{children}</div>;
              case "group-progress":
                return <div data-slot="aui_codex-progress">{children}</div>;
              case "group-reasoning-summary": {
                const running = part.status.type === "running";
                return (
                  <ReasoningRoot defaultOpen={running}>
                    <ReasoningTrigger
                      active={running}
                      label={CODEX_PART_LABELS.reasoningSummary}
                    />
                    <ReasoningContent aria-busy={running}>
                      <ReasoningText>{children}</ReasoningText>
                    </ReasoningContent>
                  </ReasoningRoot>
                );
              }
              case "group-commentary": {
                const running = part.status.type === "running";
                return (
                  <ReasoningRoot defaultOpen={running}>
                    <ReasoningTrigger
                      active={running}
                      label={CODEX_PART_LABELS.commentary}
                    />
                    <ReasoningContent aria-busy={running}>
                      <ReasoningText>{children}</ReasoningText>
                    </ReasoningContent>
                  </ReasoningRoot>
                );
              }
              case "group-plan":
                return <div data-slot="aui_codex-plan">{children}</div>;
              case "group-diff":
                return <div data-slot="aui_codex-diff">{children}</div>;
              case "group-approval":
                return <div data-slot="aui_codex-approval">{children}</div>;
              case "group-tools":
                return (
                  <ToolGroupRoot>
                    <ToolGroupTrigger
                      count={part.indices.length}
                      active={part.status.type === "running"}
                    />
                    <ToolGroupContent>{children}</ToolGroupContent>
                  </ToolGroupRoot>
                );
              case "text":
                return <MarkdownText />;
              case "reasoning":
                return <Reasoning {...part} />;
              case "tool-call":
                if (part.toolName === CODEX_PART_TOOL_NAMES.runStatus) {
                  return (
                    <RunStatusBar
                      status={resolveRunStatusForMessage(
                        part.result as RunStatusViewModel,
                        messageStatus,
                      )}
                    />
                  );
                }
                if (part.toolName === CODEX_PART_TOOL_NAMES.approval) {
                  return (
                    <ApprovalCard
                      approval={resolveApprovalForMessage(
                        part.result as ApprovalState,
                        messageStatus,
                      )}
                    />
                  );
                }
                if (part.toolName === CODEX_PART_TOOL_NAMES.plan) {
                  return <PlanCard text={String(part.result ?? "")} />;
                }
                if (part.toolName === CODEX_PART_TOOL_NAMES.diff) {
                  return <DiffSummaryCard diff={String(part.result ?? "")} />;
                }
                return part.toolUI ?? <ToolFallback {...part} />;
              default:
                return null;
            }
          }}
        </MessagePrimitive.GroupedParts>
        <MessageError />
      </div>

      <div
        data-slot="aui_assistant-message-footer"
        className={cn("ms-2 flex items-center", ACTION_BAR_HEIGHT)}
      >
        <BranchPicker />
        <AssistantActionBar />
      </div>
    </MessagePrimitive.Root>
  );
};

const AssistantActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      className="aui-assistant-action-bar-root col-start-3 row-start-2 -ms-1 flex gap-1 text-muted-foreground"
    >
      <ActionBarPrimitive.Copy asChild>
        <TooltipIconButton tooltip="Copy">
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <CopyIcon />
          </AuiIf>
        </TooltipIconButton>
      </ActionBarPrimitive.Copy>
      <ActionBarPrimitive.Reload asChild>
        <TooltipIconButton tooltip="Refresh">
          <RefreshCwIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.Reload>
      <ActionBarMorePrimitive.Root>
        <ActionBarMorePrimitive.Trigger asChild>
          <TooltipIconButton
            tooltip="More"
            className="data-[state=open]:bg-accent"
          >
            <MoreHorizontalIcon />
          </TooltipIconButton>
        </ActionBarMorePrimitive.Trigger>
        <ActionBarMorePrimitive.Content
          side="bottom"
          align="start"
          className="aui-action-bar-more-content z-50 min-w-32 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <ActionBarPrimitive.ExportMarkdown asChild>
            <ActionBarMorePrimitive.Item className="aui-action-bar-more-item flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground">
              <DownloadIcon className="size-4" />
              Export as Markdown
            </ActionBarMorePrimitive.Item>
          </ActionBarPrimitive.ExportMarkdown>
        </ActionBarMorePrimitive.Content>
      </ActionBarMorePrimitive.Root>
    </ActionBarPrimitive.Root>
  );
};

const UserMessage: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_user-message-root"
      className="fade-in slide-in-from-bottom-1 grid animate-in auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] content-start gap-y-2 px-2 duration-150 [contain-intrinsic-size:auto_60px] [content-visibility:auto] [&:where(>*)]:col-start-2"
      data-role="user"
    >
      <UserMessageAttachments />

      <div className="aui-user-message-content-wrapper relative col-start-2 min-w-0">
        <div className="aui-user-message-content wrap-break-word peer rounded-2xl bg-muted px-4 py-2.5 text-foreground empty:hidden">
          <MessagePrimitive.Parts />
        </div>
        <div className="aui-user-action-bar-wrapper absolute start-0 top-1/2 -translate-x-full -translate-y-1/2 pe-2 peer-empty:hidden rtl:translate-x-full">
          <UserActionBar />
        </div>
      </div>

      <BranchPicker
        data-slot="aui_user-branch-picker"
        className="col-span-full col-start-1 row-start-3 -me-1 justify-end"
      />
    </MessagePrimitive.Root>
  );
};

const UserActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      className="aui-user-action-bar-root flex flex-col items-end"
    >
      <ActionBarPrimitive.Edit asChild>
        <TooltipIconButton tooltip="Edit" className="aui-user-action-edit p-4">
          <PencilIcon />
        </TooltipIconButton>
      </ActionBarPrimitive.Edit>
    </ActionBarPrimitive.Root>
  );
};

const EditComposer: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_edit-composer-wrapper"
      className="flex flex-col px-2"
    >
      <ComposerPrimitive.Root className="aui-edit-composer-root ms-auto flex w-full max-w-[85%] flex-col rounded-2xl bg-muted">
        <ComposerPrimitive.Input
          className="aui-edit-composer-input min-h-14 w-full resize-none bg-transparent p-4 text-foreground text-sm outline-none"
          autoFocus
        />
        <div className="aui-edit-composer-footer mx-3 mb-3 flex items-center gap-2 self-end">
          <ComposerPrimitive.Cancel asChild>
            <Button variant="ghost" size="sm">
              Cancel
            </Button>
          </ComposerPrimitive.Cancel>
          <ComposerPrimitive.Send asChild>
            <Button size="sm">Update</Button>
          </ComposerPrimitive.Send>
        </div>
      </ComposerPrimitive.Root>
    </MessagePrimitive.Root>
  );
};

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({
  className,
  ...rest
}) => {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      className={cn(
        "aui-branch-picker-root -ms-2 me-2 inline-flex items-center text-muted-foreground text-xs",
        className,
      )}
      {...rest}
    >
      <BranchPickerPrimitive.Previous asChild>
        <TooltipIconButton tooltip="Previous">
          <ChevronLeftIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Previous>
      <span className="aui-branch-picker-state font-medium">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next asChild>
        <TooltipIconButton tooltip="Next">
          <ChevronRightIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
};
