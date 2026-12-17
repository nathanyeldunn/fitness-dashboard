import { describe, expect, it } from "vitest";
import { widgetScript } from "./widgetSync";

describe("widgetScript", () => {
  const script = widgetScript("https://example.test", 'a"b$c');

  it("fills in the address and secret safely", () => {
    expect(script).toContain('const URL_ = "https://example.test/api/streak";');
    expect(script).toContain('const SECRET = "a\\"b$c";');
  });

  it("is valid JavaScript", () => {
    const AsyncFunction = (async () => {}).constructor as new (body: string) => unknown;
    expect(() => new AsyncFunction(script)).not.toThrow();
  });
});
