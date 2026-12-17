export type ChangeKind = "lb" | "percent";

const key = (kind: ChangeKind) => (kind === "lb" ? "fitness-dashboard:showPounds" : "fitness-dashboard:showPercents");

/** Which change figures the current strength page shows. Both on unless turned off. */
export const getShowChange = (kind: ChangeKind) => localStorage.getItem(key(kind)) !== "off";
export const setShowChange = (kind: ChangeKind, show: boolean) => localStorage.setItem(key(kind), show ? "on" : "off");
