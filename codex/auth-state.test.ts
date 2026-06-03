import { describe, expect, test } from "bun:test";
import {
  canStartCodexTurn,
  normalizeAccountReadResponse,
  toAuthFailedState,
  toAuthenticatingAuthState,
} from "./auth-state";

describe("Codex auth state helpers", () => {
  test("normalizeAccountReadResponse prefers an account over auth requirements", () => {
    expect(
      normalizeAccountReadResponse({
        account: {
          type: "chatgpt",
          email: "user@example.com",
          planType: "plus",
        },
        requiresOpenaiAuth: false,
      }),
    ).toEqual({
      status: "authenticated",
      account: {
        type: "chatgpt",
        email: "user@example.com",
        planType: "plus",
      },
      requiresOpenaiAuth: false,
      pendingLogin: null,
    });
  });

  test("normalizeAccountReadResponse returns auth_not_required without an account", () => {
    expect(
      normalizeAccountReadResponse({
        account: null,
        requiresOpenaiAuth: false,
      }),
    ).toEqual({
      status: "auth_not_required",
      account: null,
      requiresOpenaiAuth: false,
      pendingLogin: null,
    });
  });

  test("normalizeAccountReadResponse returns unauthenticated when auth is required", () => {
    expect(
      normalizeAccountReadResponse({
        account: null,
        requiresOpenaiAuth: true,
      }),
    ).toEqual({
      status: "unauthenticated",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: null,
    });
  });

  test("toAuthenticatingAuthState keeps browser login details", () => {
    expect(
      toAuthenticatingAuthState({
        loginId: "login_123",
        authUrl: "https://chatgpt.com/auth",
      }),
    ).toEqual({
      status: "authenticating",
      account: null,
      requiresOpenaiAuth: true,
      pendingLogin: {
        loginId: "login_123",
        authUrl: "https://chatgpt.com/auth",
      },
    });
  });

  test("toAuthFailedState uses error messages and fallback text", () => {
    expect(toAuthFailedState(new Error("rpc failed"))).toMatchObject({
      status: "auth_failed",
      error: "rpc failed",
    });
    expect(toAuthFailedState(null, "fallback")).toMatchObject({
      status: "auth_failed",
      error: "fallback",
    });
    expect(toAuthFailedState("transport failed")).toMatchObject({
      status: "auth_failed",
      error: "transport failed",
    });
  });

  test("canStartCodexTurn allows only authenticated and auth_not_required states", () => {
    expect(
      canStartCodexTurn({
        status: "authenticated",
        account: { type: "apiKey" },
        requiresOpenaiAuth: true,
        pendingLogin: null,
      }),
    ).toBe(true);
    expect(
      canStartCodexTurn({
        status: "auth_not_required",
        account: null,
        requiresOpenaiAuth: false,
        pendingLogin: null,
      }),
    ).toBe(true);
    expect(
      canStartCodexTurn({
        status: "unauthenticated",
        account: null,
        requiresOpenaiAuth: true,
        pendingLogin: null,
      }),
    ).toBe(false);
  });
});
