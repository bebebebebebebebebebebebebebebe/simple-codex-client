import { describe, expect, test } from "bun:test";

import type { CodexAuthState } from "../codex/auth-state";
import {
  authApiErrorResponse,
  authLogoutApiErrorResponse,
  authStateResponse,
  parseAuthRefreshToken,
  parseChatGptLoginId,
  serializeAuthState,
} from "./auth-api";

describe("auth API helpers", () => {
  test("serializes every auth state with the shared wire envelope", () => {
    const states: CodexAuthState[] = [
      {
        status: "authenticated",
        account: { type: "apiKey" },
        requiresOpenaiAuth: true,
        pendingLogin: null,
      },
      {
        status: "auth_not_required",
        account: null,
        requiresOpenaiAuth: false,
        pendingLogin: null,
      },
      {
        status: "unauthenticated",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: null,
      },
      {
        status: "authenticating",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: {
          loginId: "login_123",
          authUrl: "https://chatgpt.com/auth",
        },
      },
      {
        status: "auth_failed",
        account: null,
        requiresOpenaiAuth: null,
        pendingLogin: null,
        error: "account read failed",
      },
    ];

    expect(states.map(serializeAuthState)).toEqual([
      {
        ok: true,
        status: "authenticated",
        account: { type: "apiKey" },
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
      {
        ok: true,
        status: "unauthenticated",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: null,
        error: null,
      },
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
    ]);
  });

  test("returns serialized auth state as HTTP 200 JSON", async () => {
    const response = authStateResponse({
      status: "unauthenticated",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: null,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      status: "unauthenticated",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: null,
      error: null,
    });
  });

  test("parses refreshToken only when the value is exactly true", () => {
    expect(parseAuthRefreshToken(new URLSearchParams())).toBe(false);
    expect(
      parseAuthRefreshToken(new URLSearchParams({ refreshToken: "false" })),
    ).toBe(false);
    expect(
      parseAuthRefreshToken(new URLSearchParams({ refreshToken: "TRUE" })),
    ).toBe(false);
    expect(
      parseAuthRefreshToken(new URLSearchParams({ refreshToken: "true" })),
    ).toBe(true);
  });

  test("returns a trimmed ChatGPT login id from a valid body", () => {
    expect(parseChatGptLoginId({ loginId: "  login_123  " })).toBe(
      "login_123",
    );
  });

  test("rejects invalid ChatGPT login cancel bodies", () => {
    expect(parseChatGptLoginId(null)).toBeNull();
    expect(parseChatGptLoginId({})).toBeNull();
    expect(parseChatGptLoginId({ loginId: 123 })).toBeNull();
    expect(parseChatGptLoginId({ loginId: "  " })).toBeNull();
  });

  test("returns validation and unexpected errors with their HTTP status", async () => {
    const validationResponse = authApiErrorResponse(
      new Error("loginId is required"),
      400,
    );
    const unexpectedResponse = authApiErrorResponse(new Error("rpc failed"));

    expect(validationResponse.status).toBe(400);
    expect(await validationResponse.json()).toEqual({
      ok: false,
      error: "loginId is required",
    });
    expect(unexpectedResponse.status).toBe(500);
    expect(await unexpectedResponse.json()).toEqual({
      ok: false,
      error: "rpc failed",
    });
  });

  test("maps active-turn logout conflicts to HTTP 409", async () => {
    const conflictResponse = authLogoutApiErrorResponse(
      new Error("cannot log out while a turn is active"),
    );
    const unexpectedResponse = authLogoutApiErrorResponse(
      new Error("rpc failed"),
    );

    expect(conflictResponse.status).toBe(409);
    expect(await conflictResponse.json()).toEqual({
      ok: false,
      error: "cannot log out while a turn is active",
    });
    expect(unexpectedResponse.status).toBe(500);
  });
});
