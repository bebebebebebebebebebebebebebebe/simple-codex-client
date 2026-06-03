import type { CodexAuthState } from "./auth-state";

/**
 * 認証状態により Codex turn の開始が拒否されたことを表す例外。
 */
export class CodexAuthRequiredError extends Error {
  /**
   * 拒否判定に使われた正規化済み認証状態。
   */
  readonly authState: CodexAuthState;

  /**
   * 認証拒否例外を生成する。
   *
   * @param authState - turn 開始を拒否した時点の認証状態。
   */
  constructor(authState: CodexAuthState) {
    super(`Codex authentication prevents turn start: ${authState.status}`);
    this.name = "CodexAuthRequiredError";
    this.authState = authState;
  }
}

/**
 * 不明な例外が Codex 認証拒否例外かを判定する。
 *
 * @param error - 判定対象の値。
 * @returns Codex 認証拒否例外なら `true`。
 */
export const isCodexAuthRequiredError = (
  error: unknown,
): error is CodexAuthRequiredError => {
  return error instanceof CodexAuthRequiredError;
};
