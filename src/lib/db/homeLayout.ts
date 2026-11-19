import { db } from "./database";
import type { HomeWidgetInstance } from "./schema";

const HOME_LAYOUT_ID = "singleton";

/** Empty until the user adds widgets — no default layout is baked in. */
export async function getHomeLayout(): Promise<HomeWidgetInstance[]> {
  const rec = await db.homeLayout.get(HOME_LAYOUT_ID);
  return rec?.widgets ?? [];
}

export async function saveHomeLayout(widgets: HomeWidgetInstance[]): Promise<void> {
  await db.homeLayout.put({ id: HOME_LAYOUT_ID, widgets });
}
