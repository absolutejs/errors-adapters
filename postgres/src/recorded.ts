import type { IssueStore } from "@absolutejs/errors";
import {
  recordErrorsFailure,
  recordErrorsSuccess,
} from "@absolutejs/errors/health";
import { Effect } from "effect";

/** Record one store operation in the `errors_storage` check: a failure by
 *  its kind (the typed error keeps the driver's as its cause), a defect too.
 *  The key is the operation, never a project or fingerprint. */
export const recorded = <Value, Failure, Requirements>(
  key: string,
  effect: Effect.Effect<Value, Failure, Requirements>,
): Effect.Effect<Value, Failure, Requirements> =>
  effect.pipe(
    Effect.tapBoth({
      onFailure: (error) =>
        Effect.sync(() => recordErrorsFailure("storage", key, error)),
      onSuccess: () => Effect.sync(() => recordErrorsSuccess("storage", key)),
    }),
    Effect.tapDefect((defect) =>
      Effect.sync(() => recordErrorsFailure("storage", key, defect)),
    ),
  );

/* `record` and `recordCoalesced` are recorded by @absolutejs/errors itself. */
const OPERATIONS = [
  "assign",
  "getIssue",
  "listEvents",
  "listIssues",
  "setState",
] as const;

/** The store with its reads and state changes recorded, so a broken issue
 *  list or triage action reaches `errors_storage`, not just broken captures. */
export const recordedStore = <Store extends IssueStore>(
  store: Store,
): Store => {
  const wrapped: Store = { ...store };
  for (const name of OPERATIONS) {
    const method: unknown = store[name];
    if (typeof method !== "function") continue;
    Reflect.set(wrapped, name, (...args: unknown[]) =>
      recorded(`store.${name}`, Reflect.apply(method, store, args)),
    );
  }
  return wrapped;
};
