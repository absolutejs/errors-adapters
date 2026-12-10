import { describe, expect, test } from "bun:test";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { manifest } from "../src/manifest";

describe("manifest schemas are typebox 1.x", () => {
  test("package settings are a typebox 1.x object", () => {
    expect(Type.IsObject(manifest.settings)).toBe(true);
  });

  test("every tool input is a typebox 1.x object or union", () => {
    for (const [name, tool] of Object.entries(manifest.tools ?? {})) {
      expect({
        name,
        ok: Type.IsObject(tool.input) || Type.IsUnion(tool.input),
      }).toEqual({ name, ok: true });
    }
  });

  test("implementation settings are typebox 1.x objects and their defaults apply", () => {
    const implementations = manifest.implements ?? [];
    const withSettings = implementations.filter(
      (implementation) => implementation.settings !== undefined,
    );
    expect(withSettings.length).toBe(1);
    for (const implementation of withSettings) {
      expect({
        factory: implementation.factory,
        ok: Type.IsObject(implementation.settings),
      }).toEqual({ factory: implementation.factory, ok: true });
    }
    const postgres = implementations.find(
      (implementation) => implementation.factory === "createPostgresIssueStore",
    );
    expect(postgres?.settings).toBeDefined();
    if (postgres?.settings === undefined) return;
    expect(Value.Default(postgres.settings, {})).toEqual({
      ensureSchema: true,
      tablePrefix: "error",
    });
  });
});
