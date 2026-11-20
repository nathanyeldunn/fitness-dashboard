import { createContext, useContext } from "react";

/** Opens the side menu. Null outside the app shell (tests, isolated renders). */
export const MenuContext = createContext<(() => void) | null>(null);

export function useOpenMenu(): (() => void) | null {
  return useContext(MenuContext);
}
