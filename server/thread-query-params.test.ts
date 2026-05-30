import { describe, expect, test } from "bun:test";

import {
  buildThreadListParams,
  buildThreadTurnsListParams,
} from "./thread-query-params";

describe("thread query params", () => {
  test("builds thread list params without absent optional filters", () => {
    expect(buildThreadListParams(new URLSearchParams())).toEqual({
      limit: 25,
      sourceKinds: ["appServer", "vscode"],
    });
  });

  test("preserves archived=false and explicit sourceKinds", () => {
    const params = new URLSearchParams({
      archived: "false",
      sourceKinds: "appServer",
    });

    expect(buildThreadListParams(params)).toEqual({
      limit: 25,
      archived: false,
      sourceKinds: ["appServer"],
    });
  });

  test("includes only non-empty valid thread list filters", () => {
    const params = new URLSearchParams({
      cursor: "  cursor_1  ",
      limit: "10",
      searchTerm: "  codex  ",
      cwd: "  /repo  ",
      sortKey: "updated_at",
    });

    expect(buildThreadListParams(params)).toEqual({
      cursor: "cursor_1",
      limit: 10,
      searchTerm: "codex",
      cwd: "/repo",
      sortKey: "updated_at",
      sourceKinds: ["appServer", "vscode"],
    });
  });

  test("builds turns list params without absent cursor", () => {
    expect(buildThreadTurnsListParams(new URLSearchParams())).toEqual({
      limit: 50,
      sortDirection: "desc",
      itemsView: "summary",
    });
  });

  test("includes explicit turns list filters", () => {
    const params = new URLSearchParams({
      cursor: "cursor_1",
      limit: "5",
      sortDirection: "asc",
      itemsView: "full",
    });

    expect(buildThreadTurnsListParams(params)).toEqual({
      cursor: "cursor_1",
      limit: 5,
      sortDirection: "asc",
      itemsView: "full",
    });
  });
});
