import { describe, expect, it } from "vitest";
import { readWebFood } from "../api/web";
import { closeLocalFoods, matchLocalFoods } from "../src/lib/foodCandidates";
import type { RecipeRecord } from "../src/lib/db/schema";

const recipe = (name: string, nicknames?: string): RecipeRecord => ({
  id: name, name, nicknames, proteinPerServing: 40, caloriesPerServing: 400, carbsPerServing: 30, fatPerServing: 10, createdAt: "",
});
const recipes = [recipe("White Chicken Chili", "wcc"), recipe("Chicken Rice Bowl")];
const names = (list: { description: string }[]) => list.map((c) => c.description);

describe("saved names", () => {
  it("matches a full name or nickname exactly", () => {
    expect(matchLocalFoods(["white chicken chili"], [], recipes)[0]).toMatchObject({ description: "White Chicken Chili", exact: true });
    expect(matchLocalFoods(["wcc"], [], recipes)[0]).toMatchObject({ description: "White Chicken Chili", exact: true });
  });
  it("offers a shortened name for confirmation", () => {
    expect(matchLocalFoods(["chicken chili"], [], recipes)).toEqual([]);
    expect(names(closeLocalFoods(["chicken chili"], [], recipes))).toEqual(["White Chicken Chili"]);
    expect(names(closeLocalFoods(["chili"], [], recipes))).toEqual(["White Chicken Chili"]);
  });
  it("does not guess from a single ingredient word", () => {
    expect(closeLocalFoods(["chicken"], [], recipes)).toEqual([]);
    expect(closeLocalFoods(["rice"], [], recipes)).toEqual([]);
  });
});

describe("web results", () => {
  const url = "https://example.com/menu";
  const answer = { found: true, name: "Spicy Sandwich", brand: "Example", serving_label: "sandwich", calories: 550, protein: 34, carbs: 47, fat: 25, sodium: 1750, source_url: url };

  it("accepts numbers cited to a page the search returned", () => {
    expect(readWebFood(answer, new Set([url]))).toMatchObject({ calories: 550, sourceUrl: url, micros: { sodium: 1750 } });
  });
  it("rejects an uncited, missing or implausible answer", () => {
    expect(readWebFood(answer, new Set())).toBeNull();
    expect(readWebFood({ ...answer, protein: undefined }, new Set([url]))).toBeNull();
    expect(readWebFood({ ...answer, calories: -1 }, new Set([url]))).toBeNull();
    expect(readWebFood({ found: false }, new Set([url]))).toBeNull();
  });
});
