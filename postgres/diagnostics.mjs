// Static review only. Never open a database or echo issue contents.
const from = "@absolutejs/errors-postgres";
const methods = [
  "record",
  "recordCoalesced",
  "listIssues",
  "getIssue",
  "setState",
  "assign",
  "listEvents",
];
const targets = [
  { name: "createPostgresIssueStore", from, methods },
  { name: "createDrizzleIssueStore", from, methods },
  {
    name: "createIssueTriage",
    from,
    methods: [
      "assign",
      "get",
      "list",
      "occurrences",
      "releaseStats",
      "setState",
      "stateCounts",
    ],
  },
];
function inspectErrorsPostgres(r, { absent, unknown }) {
  const {
    get,
    errors,
    warnings,
    pending,
    call,
    prod,
    optionalText,
    callback,
    limit,
  } = r;
  const levels = ["error", "fatal", "info", "warning"],
    states = ["resolved", "ignored", "unresolved"];
  function check(v, label, valid, optional = false) {
    if (v === unknown) pending.add(label);
    else if (!(optional && v === absent) && !valid(v))
      errors.add("Check " + label);
  }
  const string = (v) => typeof v === "string" && v.trim().length > 0;
  const arg = (index, label, valid = string, optional = false) =>
    check(call.argumentLiteral(index), label, valid, optional);
  function event(prefix = "") {
    for (const key of ["project", "fingerprint", "name"]) r.text(prefix + key);
    check(
      get(prefix + "message"),
      prefix + "message",
      (v) => typeof v === "string",
    );
    check(get(prefix + "level"), prefix + "level", (v) => levels.includes(v));
    check(get(prefix + "at"), prefix + "at", Number.isFinite);
  }
  function noArgs() {
    if (call.argumentLiteral(0) !== absent)
      warnings.add("This operation takes no arguments");
  }

  const triage = call.name === "createIssueTriage";
  function list(key, valid) {
    const entries = call.members(key, "list");
    if (entries) {
      for (const entry of entries) check(entry.literal("$self"), key, valid);
    } else if (get(key) !== absent) {
      if (call.objectLiteral(key)) errors.add("Use an array for " + key);
      else check(get(key), key, () => false);
    }
  }
  if (!call.method) {
    if (call.name === "createPostgresIssueStore") {
      callback("sql");
      if (call.callback("sql") === true)
        warnings.add(
          "Verify the SQL tag also implements unsafe for fragments and schema setup",
        );
      check(
        get("tablePrefix"),
        "tablePrefix",
        (v) => typeof v === "string" && /^[a-zA-Z_][a-zA-Z0-9_]*$/u.test(v),
        true,
      );
      check(
        get("ensureSchema"),
        "ensureSchema",
        (v) => typeof v === "boolean",
        true,
      );
      if (prod && get("ensureSchema") !== false)
        warnings.add(
          "Confirm automatic DDL is intended or manage the schema separately",
        );
      return;
    }
    if (triage) r.methods("db", "select", "update");
    else r.methods("db", "transaction", "select", "update");
    if (triage) {
      r.text("project");
      limit("defaultLimit", 0);
      limit("maxLimit", 0);
      limit("eventSamples", 0);
      check(
        get("deployedOnly"),
        "deployedOnly",
        (v) => typeof v === "boolean",
        true,
      );
      list("excludeTitles", string);
      callback("exclude", true);
      if (get("exclude") !== absent)
        warnings.add(
          "Row exclusion runs after pagination and leaves totals unchanged",
        );
      if (
        typeof get("defaultLimit") === "number" &&
        typeof get("maxLimit") === "number" &&
        get("defaultLimit") > get("maxLimit")
      )
        warnings.add("maxLimit caps defaultLimit");
    }
    return;
  }
  if (triage) {
    switch (call.method) {
      case "list":
        limit("limit", 0);
        limit("offset", 0);
        optionalText("release");
        check(
          get("severity"),
          "severity",
          (v) => v === "error" || v === "warning",
          true,
        );
        check(get("state"), "state", (v) => states.includes(v), true);
        list("levels", (v) => levels.includes(v));
        break;
      case "assign":
        arg(0, "fingerprint");
        arg(1, "assignee", (v) => v === null || string(v));
        break;
      case "get":
        arg(0, "fingerprint");
        break;
      case "setState":
        arg(0, "fingerprint");
        arg(1, "state", (v) => states.includes(v));
        for (const key of ["release", "note", "by"])
          check(
            call.argumentLiteral(2, key),
            key,
            (v) => v === null || typeof v === "string",
            true,
          );
        break;
      case "occurrences":
        arg(0, "fingerprint");
        arg(1, "days", (v) => Number.isSafeInteger(v) && v >= 0, true);
        break;
      case "stateCounts":
        noArgs();
        break;
      case "releaseStats":
        if (call.isArray("$self")) list("$self", string);
        else if (call.objectLiteral("$self"))
          errors.add("Supply a release array");
        else check(call.argumentLiteral(0), "releases", () => false);
        break;
    }
    return;
  }
  if (call.method) {
    switch (call.method) {
      case "record":
      case "push":
        event();
        break;
      case "recordCoalesced": {
        if (r.object("representative")) event("representative.");
        r.required("occurrences");
        limit("occurrences");
        for (const k of ["firstSeen", "lastSeen"])
          check(get(k), k, Number.isFinite);
        if (
          typeof get("firstSeen") === "number" &&
          typeof get("lastSeen") === "number" &&
          get("firstSeen") > get("lastSeen")
        )
          errors.add("Keep firstSeen at or before lastSeen");
        if (!call.isArray("samples"))
          check(get("samples"), "samples", () => false);
        const samples = call.members("samples", "list");
        if (
          samples &&
          typeof get("occurrences") === "number" &&
          samples.length > get("occurrences")
        )
          errors.add("Do not supply more samples than occurrences");
        break;
      }
      case "listIssues":
        limit("limit", 0);
        optionalText("project");
        optionalText("environment");
        check(get("state"), "state", (v) => states.includes(v), true);
        break;
      case "getIssue":
      case "listEvents":
      case "assign":
      case "setState":
        arg(0, "project");
        arg(1, "fingerprint");
        if (call.method === "setState")
          arg(2, "state", (v) => states.includes(v));
        if (call.method === "assign")
          arg(2, "assignee", (v) => v === null || string(v));
        if (call.method === "listEvents")
          arg(2, "limit", (v) => Number.isSafeInteger(v) && v >= 0, true);
        break;
    }
  }
}
export default {
  contract: 1,
  check(context) {
    if (!context.reviewSource)
      return [
        {
          id: "source",
          label: "errors-postgres diagnostics",
          status: "skip",
          detail: "Use Doctor 0.147.0 or later for package source checks.",
        },
      ];
    return context.reviewSource(targets, inspectErrorsPostgres);
  },
};
