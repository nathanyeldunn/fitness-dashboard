export type ThemePref = "dark" | "light" | "system";
export type Theme = "dark" | "light";

/** Also read by the pre-paint script in index.html; keep the two in step. */
export const THEME_KEY = "theme";
const THEME_COLOR: Record<Theme, string> = { dark: "#08101b", light: "#f3f5f9" };

export function parseThemePref(value: string | null): ThemePref {
  return value === "light" || value === "system" ? value : "dark";
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === "system") return systemDark ? "dark" : "light";
  return pref;
}

export function getThemePref(): ThemePref {
  try {
    return parseThemePref(localStorage.getItem(THEME_KEY));
  } catch {
    return "dark";
  }
}

function applyTheme(pref: ThemePref): void {
  const theme = resolveTheme(pref, matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  applyTheme(pref);
}

/** Applies the saved theme and follows the system setting while "system" is chosen. */
export function initTheme(): void {
  applyTheme(getThemePref());
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(getThemePref()));
}
