import { expect, test } from "bun:test";
import { getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { errorDrizzleSchema, errorEvents, errorIssues } from "../src/drizzle";

// Typecheck-level guard: under drizzle-orm 1.0.0-rc.6 a table whose type was
// built against an older drizzle (whose table config lacks `isAlias`) is not
// assignable to `PgTable`, and consumers fail to typecheck. `tsc --noEmit`
// covers this file, so a regression fails the package typecheck.
const tables: PgTable[] = [
  errorIssues,
  errorEvents,
  errorDrizzleSchema.errorIssues,
  errorDrizzleSchema.errorEvents,
];

test("exported tables are drizzle rc.6 PgTables", () => {
  expect(tables.map((table) => getTableName(table))).toEqual([
    "error_issues",
    "error_events",
    "error_issues",
    "error_events",
  ]);
});
