import { db } from "./database";
import type { CustomFoodRecord } from "./schema";

export type CustomFoodFields = Omit<CustomFoodRecord, "id" | "createdAt">;

export async function getAllCustomFoods(): Promise<CustomFoodRecord[]> {
  return db.customFoods.orderBy("name").toArray();
}

export async function createCustomFood(fields: CustomFoodFields): Promise<string> {
  const id = `customfood_${crypto.randomUUID()}`;
  await db.customFoods.add({ id, ...fields, createdAt: new Date().toISOString() });
  return id;
}

export async function updateCustomFood(id: string, fields: CustomFoodFields): Promise<void> {
  await db.customFoods.update(id, fields);
}

/** Removes the food from future lookups only — log entries made from it keep their own macros. Any remembered matches pointing at it are dropped. */
export async function deleteCustomFood(id: string): Promise<void> {
  await db.transaction("rw", [db.customFoods, db.foodMatches], async () => {
    await db.customFoods.delete(id);
    await db.foodMatches.filter((m) => m.source === "custom" && m.refId === id).delete();
  });
}
