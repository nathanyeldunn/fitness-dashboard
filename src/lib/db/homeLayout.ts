import { db } from "./database";
import type { HomeWidgetInstance } from "./schema";

const HOME_LAYOUT_ID = "singleton";

/**
 * A page's saved widgets. A page that has never been saved returns `null` (the caller seeds its starting
 * widgets). The Status page ignores layouts saved before it was reset to the redesigned default.
 */
export async function getPageLayout(page: string): Promise<HomeWidgetInstance[] | null> {
  const rec = await db.homeLayout.get(HOME_LAYOUT_ID);
  if (page === "status" && !rec?.statusReset) return null;
  return rec?.pages?.[page] ?? null;
}

export async function savePageLayout(page: string, widgets: HomeWidgetInstance[]): Promise<void> {
  const rec = await db.homeLayout.get(HOME_LAYOUT_ID);
  await db.homeLayout.put({ id: HOME_LAYOUT_ID, widgets: rec?.widgets ?? [], statusReset: rec?.statusReset || page === "status", pages: { ...rec?.pages, [page]: widgets } });
}
