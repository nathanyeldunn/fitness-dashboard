import { createContext, useContext } from "react";

/**
 * Set to a date when a detail view is shown inside a timeline section: the view
 * opens on that date and drops its own header and date stepper.
 */
export const EmbeddedContext = createContext<string | null>(null);

export const useEmbeddedDate = () => useContext(EmbeddedContext);
