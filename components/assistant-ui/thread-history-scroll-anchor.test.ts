import { afterEach, describe, expect, test } from "bun:test";
import {
  captureThreadHistoryScrollAnchor,
  restoreThreadHistoryScrollAnchor,
} from "./thread-history-scroll-anchor";

type Rect = {
  bottom: number;
  top: number;
};

type FakeElement = {
  dataset: { messageId?: string };
  getBoundingClientRect(): Rect;
  isConnected: boolean;
  querySelector<T extends Element>(selector: string): T | null;
  querySelectorAll<T extends Element>(selector: string): NodeListOf<T>;
  scrollTop: number;
  style: { scrollBehavior: string };
};

const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
const originalResizeObserver = globalThis.ResizeObserver;
const originalMutationObserver = globalThis.MutationObserver;

let frameId = 0;
let frameTime = 0;
let frames = new Map<number, FrameRequestCallback>();
let resizeCallbacks: ResizeObserverCallback[] = [];
let mutationCallbacks: MutationCallback[] = [];

const setGlobal = <Key extends keyof typeof globalThis>(
  key: Key,
  value: (typeof globalThis)[Key],
): void => {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value,
    writable: true,
  });
};

const flushFrame = (): void => {
  frameTime += 25;
  const callbacks = [...frames.values()];
  frames.clear();
  for (const callback of callbacks) callback(frameTime);
};

const createMessage = (messageId: string, rect: Rect): FakeElement => ({
  dataset: { messageId },
  getBoundingClientRect: () => rect,
  isConnected: true,
  querySelector: () => null,
  querySelectorAll: () => [] as never,
  scrollTop: 0,
  style: { scrollBehavior: "" },
});

const createViewport = (
  messages: FakeElement[],
): { group: FakeElement; viewport: FakeElement } => {
  const group = createMessage("group", { bottom: 0, top: 0 });
  const viewport: FakeElement = {
    dataset: {},
    getBoundingClientRect: () => ({ bottom: 500, top: 0 }),
    isConnected: true,
    querySelector: (selector) =>
      (selector === '[data-slot="aui_message-group"]' ? group : null) as never,
    querySelectorAll: (selector) =>
      (selector === "[data-message-id]" ? messages : []) as never,
    scrollTop: 0,
    style: { scrollBehavior: "smooth" },
  };

  return { group, viewport };
};

class FakeResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resizeCallbacks.push(callback);
  }

  disconnect(): void {}
  observe(): void {}
  unobserve(): void {}
}

class FakeMutationObserver {
  constructor(callback: MutationCallback) {
    mutationCallbacks.push(callback);
  }

  disconnect(): void {}
  observe(): void {}
  takeRecords(): MutationRecord[] {
    return [];
  }
}

afterEach(() => {
  frames.clear();
  resizeCallbacks = [];
  mutationCallbacks = [];
  frameId = 0;
  frameTime = 0;
  setGlobal("requestAnimationFrame", originalRequestAnimationFrame);
  setGlobal("cancelAnimationFrame", originalCancelAnimationFrame);
  setGlobal("ResizeObserver", originalResizeObserver);
  setGlobal("MutationObserver", originalMutationObserver);
});

describe("thread history scroll anchor", () => {
  test("captures the topmost visible message", () => {
    const { viewport } = createViewport([
      createMessage("above", { bottom: -10, top: -30 }),
      createMessage("top", { bottom: 40, top: -10 }),
      createMessage("lower", { bottom: 120, top: 80 }),
    ]);

    expect(
      captureThreadHistoryScrollAnchor(viewport as unknown as HTMLElement),
    ).toMatchObject({
      messageId: "top",
      relativeTop: -10,
    });
  });

  test("keeps correcting the anchor until layout changes settle", () => {
    setGlobal("requestAnimationFrame", ((callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    }) as typeof requestAnimationFrame);
    setGlobal("cancelAnimationFrame", ((id: number) => {
      frames.delete(id);
    }) as typeof cancelAnimationFrame);
    setGlobal("ResizeObserver", FakeResizeObserver as typeof ResizeObserver);
    setGlobal(
      "MutationObserver",
      FakeMutationObserver as typeof MutationObserver,
    );

    const anchor = createMessage("anchor", { bottom: 100, top: 50 });
    const { viewport } = createViewport([anchor]);
    const snapshot = captureThreadHistoryScrollAnchor(
      viewport as unknown as HTMLElement,
    );
    expect(snapshot).not.toBeNull();

    anchor.getBoundingClientRect = () => ({ bottom: 300, top: 250 });
    const cleanup = restoreThreadHistoryScrollAnchor(snapshot!);
    expect(viewport.style.scrollBehavior).toBe("auto");
    expect(viewport.scrollTop).toBe(200);

    anchor.getBoundingClientRect = () => ({ bottom: 100, top: 50 });
    flushFrame();
    anchor.getBoundingClientRect = () => ({ bottom: 140, top: 90 });
    resizeCallbacks[0]?.([] as unknown as ResizeObserverEntry[], {} as never);
    expect(viewport.scrollTop).toBe(240);

    anchor.getBoundingClientRect = () => ({ bottom: 100, top: 50 });
    for (let index = 0; index < 5; index += 1) flushFrame();
    expect(viewport.style.scrollBehavior).toBe("smooth");

    cleanup();
  });

  test("cleanup stops pending corrections and restores scroll behavior", () => {
    setGlobal("requestAnimationFrame", ((callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    }) as typeof requestAnimationFrame);
    setGlobal("cancelAnimationFrame", ((id: number) => {
      frames.delete(id);
    }) as typeof cancelAnimationFrame);

    const anchor = createMessage("anchor", { bottom: 100, top: 50 });
    const { viewport } = createViewport([anchor]);
    const snapshot = captureThreadHistoryScrollAnchor(
      viewport as unknown as HTMLElement,
    );
    anchor.getBoundingClientRect = () => ({ bottom: 300, top: 250 });

    const cleanup = restoreThreadHistoryScrollAnchor(snapshot!);
    expect(viewport.scrollTop).toBe(200);
    cleanup();
    anchor.getBoundingClientRect = () => ({ bottom: 400, top: 350 });
    flushFrame();

    expect(viewport.scrollTop).toBe(200);
    expect(viewport.style.scrollBehavior).toBe("smooth");
  });

  test("does nothing when the viewport is disconnected", () => {
    const anchor = createMessage("anchor", { bottom: 100, top: 50 });
    const { viewport } = createViewport([anchor]);
    const snapshot = captureThreadHistoryScrollAnchor(
      viewport as unknown as HTMLElement,
    );
    viewport.isConnected = false;

    restoreThreadHistoryScrollAnchor(snapshot!)();
    expect(viewport.style.scrollBehavior).toBe("smooth");
  });
});
