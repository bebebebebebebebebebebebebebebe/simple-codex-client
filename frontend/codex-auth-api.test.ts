import { describe, expect, spyOn, test } from "bun:test";

import {
  cancelCodexChatGptLogin,
  fetchCodexAuthStatus,
  logoutCodexAccount,
  parseCodexAuthApiState,
  startCodexChatGptLogin,
  type CodexAuthApiState,
} from "./codex-auth-api";

const unauthenticatedState: CodexAuthApiState = {
  ok: true,
  status: "unauthenticated",
  account: null,
  requiresOpenaiAuth: true,
  pendingLogin: null,
  error: null,
};

const jsonResponse = (value: unknown, status = 200): Response => {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
};

describe("Codex auth API client", () => {
  test("fetches auth status with optional token refresh", async () => {
    const fetchSpy = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(unauthenticatedState))
      .mockResolvedValueOnce(jsonResponse(unauthenticatedState));

    await expect(fetchCodexAuthStatus()).resolves.toEqual(unauthenticatedState);
    await expect(
      fetchCodexAuthStatus({ refreshToken: true }),
    ).resolves.toEqual(unauthenticatedState);

    expect(fetchSpy.mock.calls[0]).toEqual(["/api/auth/status", undefined]);
    expect(fetchSpy.mock.calls[1]).toEqual([
      "/api/auth/status?refreshToken=true",
      undefined,
    ]);
    fetchSpy.mockRestore();
  });

  test("posts matching requests for login start, cancel, and logout", async () => {
    const authenticatingState: CodexAuthApiState = {
      ok: true,
      status: "authenticating",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: {
        loginId: "login_123",
        authUrl: "https://chatgpt.com/auth",
      },
      error: null,
    };
    const fetchSpy = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(authenticatingState))
      .mockResolvedValueOnce(jsonResponse(unauthenticatedState))
      .mockResolvedValueOnce(jsonResponse(unauthenticatedState));

    await expect(startCodexChatGptLogin()).resolves.toEqual(authenticatingState);
    await expect(cancelCodexChatGptLogin("login_123")).resolves.toEqual(
      unauthenticatedState,
    );
    await expect(logoutCodexAccount()).resolves.toEqual(unauthenticatedState);

    expect(fetchSpy.mock.calls).toEqual([
      ["/api/auth/login/chatgpt", { method: "POST" }],
      [
        "/api/auth/login/cancel",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ loginId: "login_123" }),
        },
      ],
      ["/api/auth/logout", { method: "POST" }],
    ]);
    fetchSpy.mockRestore();
  });

  test("parses every auth status variant", () => {
    const states: CodexAuthApiState[] = [
      {
        ok: true,
        status: "authenticated",
        account: { type: "chatgpt", email: "user@example.com" },
        requiresOpenaiAuth: true,
        pendingLogin: null,
        error: null,
      },
      {
        ok: true,
        status: "auth_not_required",
        account: null,
        requiresOpenaiAuth: false,
        pendingLogin: null,
        error: null,
      },
      unauthenticatedState,
      {
        ok: true,
        status: "authenticating",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: {
          loginId: "login_123",
          authUrl: "https://chatgpt.com/auth",
        },
        error: null,
      },
      {
        ok: true,
        status: "auth_failed",
        account: null,
        requiresOpenaiAuth: null,
        pendingLogin: null,
        error: "account read failed",
      },
    ];

    expect(states.map(parseCodexAuthApiState)).toEqual(states);
  });

  test("throws backend error messages and non-JSON fallbacks", async () => {
    const fetchSpy = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({ ok: false, error: "cannot log out" }, 409),
      )
      .mockResolvedValueOnce(new Response("not json", { status: 500 }));

    await expect(logoutCodexAccount()).rejects.toThrow("cannot log out");
    await expect(fetchCodexAuthStatus()).rejects.toThrow(
      "Codex auth status request failed: 500",
    );
    fetchSpy.mockRestore();
  });

  test("rejects invalid success payloads", () => {
    expect(() =>
      parseCodexAuthApiState({
        ...unauthenticatedState,
        requiresOpenaiAuth: false,
      }),
    ).toThrow("Invalid Codex auth API response");
    expect(() =>
      parseCodexAuthApiState({
        ok: true,
        status: "authenticating",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: null,
        error: null,
      }),
    ).toThrow("Invalid Codex auth API response");
    expect(() =>
      parseCodexAuthApiState({
        ok: true,
        status: "auth_failed",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: null,
        error: "failed",
      }),
    ).toThrow("Invalid Codex auth API response");
  });
});
