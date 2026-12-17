import { describe, expect, it } from "vitest";
import { sectionForScreen } from "./nav";

describe("sectionForScreen", () => {
  it("maps a screen to its tab", () => {
    expect(sectionForScreen("calendar")).toBe("training");
    expect(sectionForScreen("recovery")).toBe("body");
  });
  it("falls back to Today", () => {
    expect(sectionForScreen("unknown")).toBe("status");
  });
});
