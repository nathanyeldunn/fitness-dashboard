import { describe, expect, it } from "vitest";
import { readLabel } from "../api/label";

const good = {
  is_label: true, product_name: "Protein Bar", serving_label: "1 bar (60g)", serving_grams: 60,
  calories: 200, protein_g: 20, carbs_g: 20, fat_g: 6,
  sodium_mg: 150, potassium_mg: null, calcium_mg: null, iron_mg: null, vitamin_c_mg: null, vitamin_d_mcg: null,
};

describe("readLabel", () => {
  it("accepts a complete label and keeps only printed micros", () => {
    const f = readLabel(good);
    expect(f).toMatchObject({ name: "Protein Bar", servingGrams: 60, calories: 200, protein: 20, micros: { sodium: 150 }, warning: null });
    expect(f?.micros).not.toHaveProperty("potassium");
  });
  it("rejects non-labels and any missing macro (never fills in a number)", () => {
    expect(readLabel({ ...good, is_label: false })).toBeNull();
    expect(readLabel({ ...good, protein_g: null })).toBeNull();
    expect(readLabel({ ...good, calories: -5 })).toBeNull();
    expect(readLabel(null)).toBeNull();
  });
  it("flags calories that don't match the macros", () => {
    expect(readLabel({ ...good, calories: 600 })?.warning).toMatch(/don't match/);
  });
});
