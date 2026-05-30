import type { ThreadListParams, ThreadTurnsListParams } from "../codex/types";

export const defaultThreadSourceKinds = ["appServer", "vscode"] as const;

/**
 * 正の整数 query parameter を読み取り、不正または未指定なら fallback を返す。
 *
 * @param searchParams - URL の query parameter。
 * @param name - 読み取る parameter 名。
 * @param fallback - 未指定または不正値の場合に使う値。
 * @returns Codex API に渡せる正の整数値。
 */
export const parsePositiveIntParam = (
  searchParams: URLSearchParams,
  name: string,
  fallback: number,
): number => {
  const value = Number(searchParams.get(name) ?? fallback);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const parseBooleanParam = (
  searchParams: URLSearchParams,
  name: string,
): boolean | undefined => {
  const value = searchParams.get(name);
  if (value === null) return undefined;
  return value === "true";
};

const parseEnumParam = <T extends string>(
  searchParams: URLSearchParams,
  name: string,
  values: readonly T[],
  fallback?: T,
): T | undefined => {
  const value = searchParams.get(name);
  return values.includes(value as T) ? (value as T) : fallback;
};

const parseNonEmptyStringParam = (
  searchParams: URLSearchParams,
  name: string,
): string | undefined => {
  const value = searchParams.get(name)?.trim();
  return value ? value : undefined;
};

const parseCsvParam = (
  searchParams: URLSearchParams,
  name: string,
): string[] | undefined => {
  const value = searchParams.get(name);
  if (!value) return undefined;
  const items = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
};

/**
 * `/api/threads` の query parameter を Codex `thread/list` params に変換する。
 *
 * 未指定の optional filter は object から省き、JSON-RPC 境界へ
 * `undefined` や意図しない `null` を渡さない。
 *
 * @param searchParams - `/api/threads` request URL の query parameter。
 * @returns Codex App Server の `thread/list` に渡す subset params。
 */
export function buildThreadListParams(
  searchParams: URLSearchParams,
): ThreadListParams {
  const cursor = parseNonEmptyStringParam(searchParams, "cursor");
  const archived = parseBooleanParam(searchParams, "archived");
  const searchTerm = parseNonEmptyStringParam(searchParams, "searchTerm");
  const cwd = parseNonEmptyStringParam(searchParams, "cwd");
  const sortKey = parseEnumParam(searchParams, "sortKey", [
    "created_at",
    "updated_at",
  ] as const);
  const sourceKinds =
    parseCsvParam(searchParams, "sourceKinds") ?? [
      ...defaultThreadSourceKinds,
    ];

  return {
    ...(cursor !== undefined ? { cursor } : {}),
    limit: parsePositiveIntParam(searchParams, "limit", 25),
    ...(archived !== undefined ? { archived } : {}),
    ...(searchTerm !== undefined ? { searchTerm } : {}),
    ...(cwd !== undefined ? { cwd } : {}),
    ...(sortKey !== undefined ? { sortKey } : {}),
    sourceKinds,
  };
}

/**
 * `/api/threads/:threadId/turns` の query parameter を Codex
 * `thread/turns/list` params に変換する。
 *
 * @param searchParams - turns list request URL の query parameter。
 * @returns `threadId` 以外の Codex `thread/turns/list` subset params。
 */
export function buildThreadTurnsListParams(
  searchParams: URLSearchParams,
): Omit<ThreadTurnsListParams, "threadId"> {
  const cursor = parseNonEmptyStringParam(searchParams, "cursor");

  return {
    ...(cursor !== undefined ? { cursor } : {}),
    limit: parsePositiveIntParam(searchParams, "limit", 50),
    sortDirection: parseEnumParam(
      searchParams,
      "sortDirection",
      ["asc", "desc"] as const,
      "desc",
    ),
    itemsView: parseEnumParam(
      searchParams,
      "itemsView",
      ["notLoaded", "summary", "full"] as const,
      "summary",
    ),
  };
}
