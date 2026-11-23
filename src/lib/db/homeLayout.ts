import { db } from "./database";
import type { HomeWidgetInstance } from "./schema";

const HOME_LAYOUT_ID = "singleton";

/**
 * A page's saved widgets. A page that has never been saved returns `null` (the caller seeds its starting
 * widgets); the Status page falls back to the pre-pages layout so an existing Home carries over.
 */
export async function getPageLayout(page: string): Promise<HomeWidgetInstance[] | null> {
  const rec = await db.homeLayout.get(HOME_LAYOUT_ID);
  const saved = rec?.pages?.[page];
  if (saved) return saved;
  if (page === "status" && rec && rec.widgets.length > 0) return rec.widgets;
  return null;
}

export async function savePageLayout(page: string, widgets: HomeWidgetInstance[]): Promise<void> {
  const rec = await db.homeLayout.get(HOME_LAYOUT_ID);
  await db.homeLayout.put({ id: HOME_LAYOUT_ID, widgets: rec?.widgets ?? [], pages: { ...rec?.pages, [page]: widgets } });
}
