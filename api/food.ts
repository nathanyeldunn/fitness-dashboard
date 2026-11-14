import { guard, json, readBody, usdaFood } from "./_lib.js";

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ fdcId?: string }>(request);
  if (!body?.fdcId || !/^\d+$/.test(String(body.fdcId))) return json({ error: "Provide a numeric fdcId." }, 400);
  return usdaFood(String(body.fdcId));
}
