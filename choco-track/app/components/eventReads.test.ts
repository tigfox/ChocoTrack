import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// A web component's event is gone by the time React runs a state updater, so `fieldValue(e)` inside `setX((d) => ...)` reads
// null and crashes the page while it renders. The value must be read first. The browser caught this once; this keeps it out.
describe("event handlers", () => {
  const dir = __dirname;
  const files = readdirSync(dir).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  it("never read a field's value or checked state inside a state updater", () => {
    const bad = files.flatMap((f) =>
      readFileSync(join(dir, f), "utf8")
        .split("\n")
        .map((line, i) => ({ f, line: i + 1, text: line }))
        .filter(({ text }) => /set\w+\(\(\w+\)\s*=>[^\n]*field(Value|Checked)\(e\)/.test(text)),
    );
    expect(bad.map((b) => `${b.f}:${b.line}`)).toEqual([]);
  });
  it("finds the components it is meant to check", () => {
    expect(files).toEqual(expect.arrayContaining(["PredictiveCard.tsx", "SimulationCard.tsx", "TrackedProductsCard.tsx"]));
  });
});
