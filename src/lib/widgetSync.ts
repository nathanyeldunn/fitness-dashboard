import { getAppSecret } from "./aiApi";
import { todayISO } from "./dateUtils";
import { getLockedInStreak } from "./db/lockedInData";

/**
 * Sends the Locked In count to /api/streak for the Home Screen widget. Off until
 * switched on for this device, so a second device with its own data (the Mac)
 * can't overwrite the phone's number.
 */

const ON_KEY = "fitness-dashboard:widgetOn";

export function isWidgetOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === "on";
  } catch {
    return false;
  }
}

export function setWidgetOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(ON_KEY, "on");
    else localStorage.removeItem(ON_KEY);
  } catch {
    // Storage unavailable; the switch just won't persist.
  }
}

let lastSent = "";

/** Returns an error message, or null when sent (or there was nothing to do). */
export async function publishStreak(streak: number, date: string = todayISO(), force = false): Promise<string | null> {
  const secret = getAppSecret();
  if (!isWidgetOn() || !secret) return null;
  const key = `${date}:${streak}`;
  if (!force && key === lastSent) return null;
  try {
    const res = await fetch("/api/streak", {
      method: "POST",
      headers: { "content-type": "application/json", "x-app-secret": secret },
      body: JSON.stringify({ streak, date }),
      // Lets the request finish if the app is being closed.
      keepalive: true,
    });
    if (!res.ok) return res.status === 401 ? "App secret was rejected." : `Couldn't send your streak (${res.status}).`;
  } catch {
    return "Couldn't reach the server.";
  }
  lastSent = key;
  return null;
}

export async function publishCurrentStreak(force = false): Promise<string | null> {
  if (!isWidgetOn()) return null;
  const today = todayISO();
  return publishStreak((await getLockedInStreak(today)).current, today, force);
}

/** The Scriptable script, with this site's address and secret filled in. */
export function widgetScript(origin: string, secret: string): string {
  return `// Locked-In days widget (Scriptable)
const URL_ = ${JSON.stringify(`${origin}/api/streak`)};
const SECRET = ${JSON.stringify(secret)};

let data = null;
try {
  const req = new Request(URL_);
  req.headers = { "x-app-secret": SECRET };
  const res = await req.loadJSON();
  if (typeof res.streak === "number") {
    data = res;
    Keychain.set("lockedIn", JSON.stringify(res));
  }
} catch (e) {}
// Offline: show the last number seen.
if (!data && Keychain.contains("lockedIn")) data = JSON.parse(Keychain.get("lockedIn"));

const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
const days = data ? data.streak : null;
const color = days > 30 ? "#f5c542" : days >= 7 ? "#ff8a3d" : "#6f9fcb";

const w = new ListWidget();
w.backgroundColor = new Color("#0b1220");
function line(text, font, hex) {
  const t = w.addText(text);
  t.font = font;
  t.textColor = new Color(hex);
  t.centerAlignText();
}
line(days === null ? "–" : String(days), Font.boldRoundedSystemFont(52), color);
line(days === 1 ? "day Locked In" : "days Locked In", Font.semiboldSystemFont(14), "#e8eef6");
if (data && data.date !== today) {
  const [y, m, d] = data.date.split("-").map(Number);
  line("as of " + new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" }), Font.systemFont(11), "#8a9ab0");
}
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
Script.setWidget(w);
if (!config.runsInWidget) await w.presentSmall();
Script.complete();
`;
}
