import { get, put } from "@vercel/blob";
import { guard, json, readBody } from "./_lib.js";

/** The one thing that leaves the device for the Home Screen widget: the streak count and its date. */
const PATH = "widget/streak.json";

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ streak?: unknown; date?: unknown }>(request);
  const streak = body?.streak;
  const date = body?.date;
  if (typeof streak !== "number" || !Number.isInteger(streak) || streak < 0 || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json({ error: "Provide a whole-number streak and a date." }, 400);
  }
  try {
    await put(PATH, JSON.stringify({ streak, date }), { access: "private", allowOverwrite: true, contentType: "application/json" });
  } catch {
    return json({ error: "Couldn't save the streak on the server." }, 502);
  }
  return json({ streak, date });
}

export async function GET(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  try {
    const saved = await get(PATH, { access: "private", useCache: false });
    if (!saved?.stream) return json({ error: "Nothing sent yet. Open the app first." }, 404);
    return json(await new Response(saved.stream).json());
  } catch {
    return json({ error: "Couldn't read the streak on the server." }, 502);
  }
}
