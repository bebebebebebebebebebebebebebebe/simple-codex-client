const MESSAGE_SELECTOR = "[data-message-id]";
const MESSAGE_GROUP_SELECTOR = '[data-slot="aui_message-group"]';
const POSITION_TOLERANCE_PX = 2;
const REQUIRED_STABLE_FRAMES = 3;
const QUIET_PERIOD_MS = 100;
const MAX_KEEPER_DURATION_MS = 5_000;

/**
 * 履歴 prepend 前に保存する viewport 内 message の表示位置。
 */
export type ThreadHistoryScrollAnchor = {
  /** 履歴を追加する scroll container。 */
  viewport: HTMLElement;
  /** レイアウト変化を監視する message container。 */
  messageGroup: HTMLElement | null;
  /** prepend 後も追跡する既存 message ID。 */
  messageId: string;
  /** viewport 上端から anchor message 上端までの距離。 */
  relativeTop: number;
};

const findMessageById = (
  viewport: HTMLElement,
  messageId: string,
): HTMLElement | null => {
  for (const message of viewport.querySelectorAll<HTMLElement>(
    MESSAGE_SELECTOR,
  )) {
    if (message.dataset.messageId === messageId) return message;
  }

  return null;
};

/**
 * viewport 上端に最も近い表示中 message を履歴追加時の anchor として保存する。
 *
 * @param viewport 履歴を追加する scroll container。
 * @returns 追跡可能な message がある場合は anchor snapshot。それ以外は null。
 */
export function captureThreadHistoryScrollAnchor(
  viewport: HTMLElement,
): ThreadHistoryScrollAnchor | null {
  const viewportRect = viewport.getBoundingClientRect();
  let anchor: HTMLElement | null = null;
  let anchorTop = Number.POSITIVE_INFINITY;

  for (const message of viewport.querySelectorAll<HTMLElement>(
    MESSAGE_SELECTOR,
  )) {
    const rect = message.getBoundingClientRect();
    if (rect.bottom <= viewportRect.top || rect.top >= viewportRect.bottom) {
      continue;
    }

    if (rect.top < anchorTop) {
      anchor = message;
      anchorTop = rect.top;
    }
  }

  const messageId = anchor?.dataset.messageId;
  if (!anchor || !messageId) return null;

  return {
    viewport,
    messageGroup: viewport.querySelector<HTMLElement>(MESSAGE_GROUP_SELECTOR),
    messageId,
    relativeTop: anchorTop - viewportRect.top,
  };
}

/**
 * prepend 後のレイアウト変化を短時間監視し、既存 message の表示位置を維持する。
 *
 * assistant-ui の viewport 管理と競合しないよう、保存した message の実測位置だけを
 * 基準に補正する。返された cleanup は thread 切り替えや unmount 時にも呼び出す。
 *
 * @param snapshot prepend 前に保存した anchor snapshot。
 * @returns observer、frame callback、style 変更を破棄する cleanup。
 */
export function restoreThreadHistoryScrollAnchor(
  snapshot: ThreadHistoryScrollAnchor,
): () => void {
  const { messageGroup, messageId, relativeTop, viewport } = snapshot;
  if (!viewport.isConnected) return () => undefined;

  const previousScrollBehavior = viewport.style.scrollBehavior;
  let animationFrameId: number | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;
  let quietSince: number | null = null;
  let stableFrames = 0;
  let stopped = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  viewport.style.scrollBehavior = "auto";

  const cleanup = (): void => {
    if (stopped) return;
    stopped = true;

    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    if (timeoutId !== null) clearTimeout(timeoutId);
    viewport.style.scrollBehavior = previousScrollBehavior;
  };

  const alignAnchor = (timestamp: number): void => {
    if (!viewport.isConnected) {
      cleanup();
      return;
    }

    const anchor = findMessageById(viewport, messageId);
    if (!anchor) {
      cleanup();
      return;
    }

    const viewportTop = viewport.getBoundingClientRect().top;
    const currentRelativeTop = anchor.getBoundingClientRect().top - viewportTop;
    const delta = currentRelativeTop - relativeTop;

    if (Math.abs(delta) > POSITION_TOLERANCE_PX) {
      viewport.scrollTop += delta;
      stableFrames = 0;
      quietSince = null;
    } else {
      stableFrames += 1;
      quietSince ??= timestamp;
    }

    if (
      stableFrames >= REQUIRED_STABLE_FRAMES &&
      quietSince !== null &&
      timestamp - quietSince >= QUIET_PERIOD_MS
    ) {
      cleanup();
      return;
    }

    scheduleFrame();
  };

  const scheduleFrame = (): void => {
    if (stopped || animationFrameId !== null) return;

    animationFrameId = requestAnimationFrame((timestamp) => {
      animationFrameId = null;
      alignAnchor(timestamp);
    });
  };

  const handleLayoutChange = (): void => {
    stableFrames = 0;
    quietSince = null;
    alignAnchor(performance.now());
  };

  if (messageGroup && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(handleLayoutChange);
    resizeObserver.observe(messageGroup);
  }

  if (messageGroup && typeof MutationObserver !== "undefined") {
    mutationObserver = new MutationObserver(handleLayoutChange);
    mutationObserver.observe(messageGroup, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
  }

  timeoutId = setTimeout(cleanup, MAX_KEEPER_DURATION_MS);
  alignAnchor(performance.now());

  return cleanup;
}
