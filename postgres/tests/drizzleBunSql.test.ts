import { SQL } from "bun";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sql";
import { Effect, Option } from "effect";
import { createDrizzleIssueStore } from "../src/drizzle";

const databaseUrl = process.env.ERRORS_POSTGRES_TEST_DATABASE_URL;

test.skipIf(!databaseUrl)(
  "Bun SQL stores Drizzle event context as native JSONB objects",
  async () => {
    const client = new SQL({ max: 1, prepare: false, url: databaseUrl! });
    try {
      await client.unsafe(`
        CREATE TEMP TABLE error_issues (
          project text NOT NULL, fingerprint text NOT NULL, title text NOT NULL,
          culprit text, level text NOT NULL,
          state text NOT NULL DEFAULT 'unresolved', environment text,
          first_seen bigint NOT NULL, last_seen bigint NOT NULL,
          times_seen bigint NOT NULL DEFAULT 1, first_release text,
          last_release text, assignee text, resolved_at bigint,
          resolved_by text, resolved_release text, resolution_note text,
          PRIMARY KEY (project, fingerprint)
        );
        CREATE TEMP TABLE error_events (
          id bigserial PRIMARY KEY, project text NOT NULL,
          fingerprint text NOT NULL, at bigint NOT NULL, level text NOT NULL,
          name text NOT NULL, message text NOT NULL, stack text, release text,
          environment text, trace_id text, span_id text, replay_id text,
          tags jsonb, extra jsonb
        );
      `);
      const store = createDrizzleIssueStore({ db: drizzle({ client }) });
      await Effect.runPromise(
        store.record({
          at: 1_000,
          extra: { route: "/synthetic" },
          fingerprint: "jsonb-conformance",
          level: "error",
          message: "synthetic canary",
          name: "Error",
          project: "absolute-test",
          tags: { component: "test" },
        }),
      );

      const [stored] = await client<
        { extra_type: string; tags_type: string }[]
      >`
        SELECT jsonb_typeof(extra) AS extra_type,
               jsonb_typeof(tags) AS tags_type
        FROM error_events
        WHERE fingerprint = 'jsonb-conformance'
      `;
      expect(stored).toEqual({
        extra_type: "object",
        tags_type: "object",
      });

      // drizzle-orm rc.6's bun-sql driver no longer turns on the client's
      // `bigint` option: bigint columns in `number` mode and jsonb context must
      // still read back through the store as numbers and objects.
      const { getIssue, listEvents } = store;
      if (!getIssue || !listEvents)
        throw new Error("Drizzle store must implement getIssue and listEvents");
      const issue = await Effect.runPromise(
        getIssue("absolute-test", "jsonb-conformance"),
      );
      expect(Option.getOrNull(issue)).toMatchObject({
        firstSeen: 1_000,
        lastSeen: 1_000,
        timesSeen: 1,
      });
      const events = await Effect.runPromise(
        listEvents("absolute-test", "jsonb-conformance"),
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        at: 1_000,
        extra: { route: "/synthetic" },
        tags: { component: "test" },
      });
    } finally {
      await client.close();
    }
  },
);
