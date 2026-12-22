import { afterEach, describe, expect, test } from "bun:test";
import {
  clearErrorsHealthLog,
  createErrorsHealthChecks,
} from "@absolutejs/errors/health";
import { Effect } from "effect";
import { createPostgresIssueStore, type PostgresTag } from "../src/index";
import { makePgliteTag } from "./pglite";

afterEach(() => clearErrorsHealthLog());

const storageMessage = async () => {
  const check = createErrorsHealthChecks({ graceMs: 0 }).find(
    (entry) => entry.name === "errors_storage",
  );
  if (!check) throw new Error("no errors_storage");
  return check.check();
};

describe("errors-postgres health", () => {
  test("a schema setup that failed once is tried again, not kept", async () => {
    const { sql } = makePgliteTag();
    let failures = 1;
    const flaky = new Proxy(sql, {
      get: (target, property) => {
        if (property !== "unsafe") return Reflect.get(target, property);
        return (raw: string) => {
          if (failures > 0 && raw.includes("CREATE TABLE")) {
            failures -= 1;
            return Promise.reject(
              Object.assign(new Error("connection reset"), {
                code: "ECONNRESET",
              }),
            );
          }
          return target.unsafe(raw);
        };
      },
    }) as PostgresTag;
    const store = createPostgresIssueStore({ sql: flaky });
    const first = await Effect.runPromise(
      Effect.either(store.listIssues!({ project: "p" })),
    );
    expect(first._tag).toBe("Left");
    const second = await Effect.runPromise(store.listIssues!({ project: "p" }));
    expect(second).toEqual([]);
  });

  test("a read that fails reaches errors_storage by its kind", async () => {
    const { sql } = makePgliteTag();
    const store = createPostgresIssueStore({ ensureSchema: false, sql });
    for (let attempt = 0; attempt < 3; attempt += 1)
      await Effect.runPromise(
        Effect.either(store.listIssues!({ project: "p" })),
      );
    const result = await storageMessage();
    expect(result.status).toBe("fail");
    expect(result.message).toContain("its tables are missing or out of date");
  });
});
