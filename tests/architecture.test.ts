// Enforces ARCHITECTURE.md §2 rule 1 without a lint dependency: UI code never touches tables.
// Pages and components get data only from lib/ modules that return privacy-checked values.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe("architecture", () => {
  const ui = [...files("app"), ...files("components")];
  it("keeps database tables and query builders out of pages and components", () => {
    const offenders = ui.filter((f) => /from ["'](@\/db\/schema|\.\.\/.*db\/schema|drizzle-orm[^"']*)["']/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
  it("never renders free text from submissions on public pages (§14.4)", () => {
    const offenders = ui.filter((f) => !f.includes("admin") && /rawText|raw_text/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
