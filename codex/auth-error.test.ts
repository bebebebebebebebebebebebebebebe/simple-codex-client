import { describe, expect, test } from "bun:test";
import { CodexAuthRequiredError, isCodexAuthRequiredError } from "./auth-error";

describe("CodexAuthRequiredError", () => {
  test("keeps the rejected auth state and can be identified", () => {
    const authState = {
      status: "unauthenticated",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: null,
    } as const;
    const error = new CodexAuthRequiredError(authState);

    expect(error.authState).toBe(authState);
    expect(isCodexAuthRequiredError(error)).toBe(true);
    expect(isCodexAuthRequiredError(new Error("other"))).toBe(false);
  });
});
