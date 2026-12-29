import { expect, test } from "bun:test";
import type { IssueStore, StoredEvent } from "@absolutejs/errors";
import { Effect } from "effect";
export const testIssueEnvironments = (getStore: () => IssueStore) => {
  const run = Effect.runPromise;
  const evt = (over: Partial<StoredEvent>): StoredEvent => ({
    project: "acme",
    fingerprint: "fp-1",
    name: "Error",
    message: "test",
    at: 1000,
    level: "error",
    ...over,
  });
  test("an empty project or environment filter must not widen the query", async () => {
    const store = getStore();
    await run(store.record(evt({ environment: "prod" })));
    expect(await run(store.listIssues!({ project: "" }))).toHaveLength(0);
    expect(await run(store.listIssues!({ environment: "" }))).toHaveLength(0);
  });
  for (const grouped of [false, true]) {
    test(`out-of-order events preserve the full interval (grouped=${grouped})`, async () => {
      const store = getStore();
      await run(store.record(evt({ at: 500 })));
      const sample = evt({ at: 100 });
      const result = grouped
        ? await run(
            store.recordCoalesced!({
              firstSeen: 50,
              lastSeen: 100,
              occurrences: 2,
              representative: sample,
              samples: [sample],
            }),
          )
        : await run(store.record(sample));
      expect(result.issue.firstSeen).toBe(grouped ? 50 : 100);
      expect(result.issue.lastSeen).toBe(500);
    });
    test(`repairs only missing issue environments (grouped=${grouped})`, async () => {
      const store = getStore();
      const record = (sample: StoredEvent) =>
        grouped
          ? run(
              store.recordCoalesced!({
                firstSeen: sample.at,
                lastSeen: sample.at,
                occurrences: 1,
                representative: sample,
                samples: [sample],
              }),
            )
          : run(store.record(sample));
      await record(evt({}));
      const repaired = await record(evt({ at: 2000, environment: "dev" }));
      expect(repaired.issue.environment).toBe("dev");
      await record(evt({ at: 3000, environment: "prod" }));
      await record(evt({ at: 4000 }));
      const issues = await run(
        store.listIssues!({ project: "acme", environment: "dev" }),
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]?.timesSeen).toBe(4);
      const history = await run(store.listEvents!("acme", "fp-1"));
      expect(history.map((row) => row.environment)).toEqual([
        undefined,
        "prod",
        "dev",
        undefined,
      ]);
    });
  }

  test("a tagged sample supplies the environment when the last event is untagged", async () => {
    const store = getStore();
    const representative = evt({ at: 3000 });
    const earlier = evt({ at: 2000, environment: "dev" });
    const result = await run(
      store.recordCoalesced!({
        firstSeen: 2000,
        lastSeen: 3000,
        occurrences: 2,
        representative,
        samples: [earlier, representative],
      }),
    );
    expect(result.issue.environment).toBe("dev");
    expect(
      (await run(store.listEvents!("acme", "fp-1")))[0]?.environment,
    ).toBeUndefined();
  });
};
