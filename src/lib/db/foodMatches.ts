import { db } from "./database";
import type { FoodMatchRecord } from "./schema";

/** Cache key: the parsed search phrase, lowercased with punctuation and extra whitespace collapsed. */
export function normalizeMatchKey(query: string): string {
  return query.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function getConfirmedMatch(query: string): Promise<FoodMatchRecord | undefined> {
  const key = normalizeMatchKey(query);
  return key ? db.foodMatches.get(key) : undefined;
}

export async function saveConfirmedMatch(query: string, match: Omit<FoodMatchRecord, "key" | "confirmedAt">): Promise<void> {
  const key = normalizeMatchKey(query);
  if (!key) return;
  await db.foodMatches.put({ ...match, key, confirmedAt: new Date().toISOString() });
}

export async function dropConfirmedMatch(query: string): Promise<void> {
  await db.foodMatches.delete(normalizeMatchKey(query));
}
