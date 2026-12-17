import { describe, expect, it } from "vitest";
import { parseThemePref, resolveTheme } from "./theme";

describe("theme", () => {
  it("defaults to dark", () => {
    expect(parseThemePref(null)).toBe("dark");
    expect(parseThemePref("junk")).toBe("dark");
    expect(parseThemePref("light")).toBe("light");
  });

  it("follows the system only when asked to", () => {
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
