import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AuiIf,
  ThreadListItemMorePrimitive,
  ThreadListItemPrimitive,
  ThreadListPrimitive,
  useAuiState,
} from "@assistant-ui/react";
import { ArchiveIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import type { FC } from "react";

export const ThreadList: FC = () => {
  return (
    <ThreadListPrimitive.Root className="aui-root aui-thread-list-root flex h-full min-h-0 flex-col">
      <div className="shrink-0 pb-2">
        <ThreadListNew />
      </div>
      <div className="aui-thread-list-scroll flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
        <AuiIf condition={(s) => s.threads.isLoading}>
          <ThreadListSkeleton />
        </AuiIf>
        <AuiIf condition={(s) => !s.threads.isLoading}>
          <ThreadListPrimitive.Items>
            {() => <ThreadListItem />}
          </ThreadListPrimitive.Items>
          <ThreadListPrimitive.LoadMore asChild>
            <Button variant="ghost" className="cursor-pointer mt-2 h-8 w-full text-xs">
              さらに読み込む
            </Button>
          </ThreadListPrimitive.LoadMore>
        </AuiIf>
      </div>
    </ThreadListPrimitive.Root>
  );
};

const ThreadListNew: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning);

  return (
    <ThreadListPrimitive.New asChild>
      <Button
        variant="outline"
        disabled={isRunning}
        className="cursor-pointer aui-thread-list-new h-10 w-full justify-start gap-2 rounded-lg px-3 text-sm hover:bg-muted data-active:bg-muted"
      >
        <PlusIcon className="size-4" />
        新しいチャット
      </Button>
    </ThreadListPrimitive.New>
  );
};

const ThreadListSkeleton: FC = () => {
  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: 5 }, (_, i) => (
        <div
          key={i}
          role="status"
          aria-label="Loading threads"
          className="aui-thread-list-skeleton-wrapper flex h-9 items-center px-3"
        >
          <Skeleton className="aui-thread-list-skeleton h-4 w-full" />
        </div>
      ))}
    </div>
  );
};

const ThreadListItem: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning);

  return (
    <ThreadListItemPrimitive.Root className="aui-thread-list-item group flex h-10 min-h-9 items-center gap-2 rounded-lg border-l-2 border-transparent transition-colors hover:bg-muted focus-within:bg-muted focus-within:outline-none data-active:bg-muted data-active:font-medium">
      <ThreadListItemPrimitive.Trigger
        disabled={isRunning}
        className="cursor-pointer aui-thread-list-item-trigger flex h-full min-w-0 flex-1 items-center px-3 text-start text-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="aui-thread-list-item-title min-w-0 flex-1 truncate">
          <ThreadListItemPrimitive.Title fallback="新しいチャット" />
        </span>
      </ThreadListItemPrimitive.Trigger>
      <ThreadListItemMore />
    </ThreadListItemPrimitive.Root>
  );
};

const ThreadListItemMore: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning);

  return (
    <ThreadListItemMorePrimitive.Root>
      <ThreadListItemMorePrimitive.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={isRunning}
          className="cursor-pointer aui-thread-list-item-more me-2 size-8 p-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:bg-accent data-[state=open]:opacity-100 group-data-active:opacity-100"
        >
          <MoreHorizontalIcon className="size-4" />
          <span className="sr-only">その他の操作</span>
        </Button>
      </ThreadListItemMorePrimitive.Trigger>
      <ThreadListItemMorePrimitive.Content
        side="bottom"
        align="start"
        className="aui-thread-list-item-more-content z-50 min-w-32 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      >
        <ThreadListItemPrimitive.Archive asChild>
          <ThreadListItemMorePrimitive.Item
            disabled={isRunning}
            className="aui-thread-list-item-more-item flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
          >
            <ArchiveIcon className="size-4" />
            アーカイブ
          </ThreadListItemMorePrimitive.Item>
        </ThreadListItemPrimitive.Archive>
      </ThreadListItemMorePrimitive.Content>
    </ThreadListItemMorePrimitive.Root>
  );
};
