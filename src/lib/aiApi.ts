import type { UsdaFood, UsdaFoodDetail } from "./foodSearch";

/**
 * Client for the serverless proxy in /api. The shared secret lives only in this
 * device's localStorage (never in source); the Anthropic and USDA keys live only
 * in the server's environment.
 */

const SECRET_KEY = "fitness-dashboard:appSecret";

export function getAppSecret(): string | null {
  try {
    return localStorage.getItem(SECRET_KEY);
  } catch {
    return null;
  }
}

export function setAppSecret(secret: string | null): void {
  try {
    if (secret) localStorage.setItem(SECRET_KEY, secret);
    else localStorage.removeItem(SECRET_KEY);
  } catch {
    // Storage unavailable (private mode); the secret just won't persist.
  }
}

export type FoodState = "raw" | "cooked" | "not_applicable" | "unspecified";

export interface ParsedFoodItem {
  name: string;
  search_query: string;
  quantity: number | null;
  unit: string | null;
  state: FoodState;
  confidence: "high" | "medium" | "low";
  needs_input: string | null;
  /** Restaurant or named brand item: looked up on the web when it isn't saved. */
  branded?: boolean;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const secret = getAppSecret();
  if (!secret) throw new Error("Add your app secret first.");
  const res = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-app-secret": secret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  }).catch((e: unknown) => {
    throw new Error(e instanceof DOMException && e.name === "TimeoutError" ? "The server took too long to respond — try again." : "Couldn't reach the server.");
  });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
    throw new Error(res.status === 401 ? "App secret was rejected." : (msg ?? `Request failed (${res.status})`));
  }
  return (await res.json()) as T;
}

export async function parseFoodText(text: string, known: string[] = []): Promise<ParsedFoodItem[]> {
  return (await post<{ items: ParsedFoodItem[] }>("parse", { text, known })).items;
}

export function lookupFood(query: string, original: string): Promise<{ foods: UsdaFood[]; pickedFdcId: number | null }> {
  return post("lookup", { query, original });
}

export function proxyFoodDetail(fdcId: string): Promise<UsdaFoodDetail> {
  return post("food", { fdcId });
}

export async function proxySearch(query: string): Promise<UsdaFood[]> {
  return (await post<{ foods: UsdaFood[] }>("search", { query })).foods;
}

/** One Open Food Facts product as the proxy returns it: macros per 100 g, micros in the app's units (null = not reported). */
export interface OffProductApi {
  code: string;
  name: string;
  brand: string | null;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  servingGrams: number | null;
  servingLabel: string | null;
  micros: Record<string, number | null>;
}

export function lookupMore(query: string, original: string): Promise<{ products: OffProductApi[]; pickedCode: string | null }> {
  return post("more", { query, original });
}

/** Published numbers for one serving, with the page they came from. */
export interface WebFoodApi {
  name: string;
  brand: string | null;
  servingLabel: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  sourceUrl: string;
  micros: Record<string, number>;
}

export async function lookupWeb(query: string, original: string): Promise<WebFoodApi | null> {
  return (await post<{ food: WebFoodApi | null }>("web", { query, original })).food;
}

/** Barcode lookup: one Open Food Facts product, or exact-code USDA branded matches; both empty when the code is unknown. */
export function lookupBarcode(code: string): Promise<{ product: OffProductApi | null; foods: UsdaFood[] }> {
  return post("barcode", { code });
}
