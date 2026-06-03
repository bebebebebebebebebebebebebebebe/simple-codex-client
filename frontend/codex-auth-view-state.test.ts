import { describe, expect, test } from "bun:test";

import {
  checkingCodexAuthViewState,
  toCodexAuthFailedViewState,
} from "./codex-auth-view-state";

describe("Codex auth view state", () => {
  test("uses a frontend-only checking state before the initial request completes", () => {
    expect(checkingCodexAuthViewState).toEqual({
      status: "checking",
      account: null,
      requiresOpenaiAuth: null,
      pendingLogin: null,
      error: null,
    });
  });

  test("converts errors to auth_failed with nullable auth requirements", () => {
    expect(toCodexAuthFailedViewState(new Error("status failed"))).toEqual({
      ok: true,
      status: "auth_failed",
      account: null,
      requiresOpenaiAuth: null,
      pendingLogin: null,
      error: "status failed",
    });
  });

  test("uses strings and fallback text for unknown errors", () => {
    expect(toCodexAuthFailedViewState("transport failed")).toMatchObject({
      status: "auth_failed",
      error: "transport failed",
    });
    expect(toCodexAuthFailedViewState(null, "fallback")).toMatchObject({
      status: "auth_failed",
      error: "fallback",
    });
  });
});
