import { useEffect, useState } from "react";
import { IconX } from "./icons";
import type { SettingsSection } from "./SettingsView";
import type { WorkoutsTab } from "./WorkoutsView";
import type { HomePageId } from "./home/pages";

export type MenuTarget =
  | { kind: "page"; id: HomePageId }
  | { kind: "screen"; id: string }
  | { kind: "workouts"; tab: WorkoutsTab }
  | { kind: "settings"; section: SettingsSection };

type Item = { id: string; label: string } | { tab: WorkoutsTab; label: string };

/** Menu groups mirror the five Home pages. Screen ids match HomeView's `expanded` values. */
const GROUPS: { page: HomePageId; label: string; items: Item[] }[] = [
  { page: "status", label: "Today", items: [{ id: "daily-status", label: "Daily status" }] },
  {
    page: "training",
    label: "Training",
    items: [
      { id: "today-workout", label: "Today's workout" },
      { id: "calendar", label: "Calendar" },
      { id: "weekly-training", label: "Weekly training" },
      { id: "weekly-volume", label: "Weekly volume" },
      { tab: "workouts", label: "History" },
      { tab: "exercises", label: "Exercises" },
      { tab: "templates", label: "Templates" },
      { tab: "plans", label: "Plans" },
    ],
  },
  {
    page: "nutrition",
    label: "Nutrition",
    items: [
      { id: "protein", label: "Food log and protein" },
      { id: "water", label: "Water" },
      { id: "supplements", label: "Supplements" },
      { id: "micronutrients", label: "Micronutrients" },
    ],
  },
  {
    page: "strength",
    label: "Strength",
    items: [
      { id: "one-rep-max", label: "1RMs" },
      { id: "club", label: "1000 lb club" },
      { id: "strength-score", label: "Strength score" },
      { id: "streak", label: "Streak and PRs" },
      { id: "body-map", label: "Body map" },
    ],
  },
  {
    page: "body",
    label: "Body",
    items: [
      { id: "bodyweight", label: "Bodyweight and goal mode" },
      { id: "recovery", label: "Recovery (sleep, cardio, sauna)" },
      { id: "trends", label: "Trends" },
    ],
  },
];

const SETTINGS_ITEMS: { section: Exclude<SettingsSection, "home">; label: string }[] = [
  { section: "goals", label: "Daily and weekly goals" },
  { section: "trainingMaxes", label: "Training maxes" },
  { section: "tdee", label: "TDEE settings" },
  { section: "sections", label: "Today sections" },
  { section: "widget", label: "Home Screen widget" },
  { section: "appearance", label: "Appearance" },
  { section: "backup", label: "Backup and restore" },
];

interface Props {
  /** Which entry to highlight. */
  current: MenuTarget;
  onSelect: (target: MenuTarget) => void;
  onClose: () => void;
}

const SLIDE_MS = 220;

/** Slide-in panel from the right over a blurred, dimmed backdrop. Lists every screen, the Workouts pages and the settings sections. */
export function SideMenu({ current, onSelect, onClose }: Props) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    setShown(false);
    window.setTimeout(onClose, SLIDE_MS);
  }

  function pick(t: MenuTarget) {
    onSelect(t);
  }

  const isScreen = (id: string) => current.kind === "screen" && current.id === id;

  return (
    <div className={shown ? "side-menu side-menu--open" : "side-menu"}>
      <div className="side-menu__backdrop" onClick={close} />
      <nav className="side-menu__panel" aria-label="Menu">
        <div className="side-menu__head">
          <h2>Menu</h2>
          <button type="button" className="side-menu__close" aria-label="Close menu" onClick={close}>
            <IconX width={18} height={18} />
          </button>
        </div>

        {GROUPS.map((g) => (
          <div key={g.page}>
            <button type="button" className={current.kind === "page" && current.id === g.page ? "side-menu__label side-menu__label--link side-menu__label--on" : "side-menu__label side-menu__label--link"} onClick={() => pick({ kind: "page", id: g.page })}>
              {g.label}
            </button>
            {g.items.map((it) =>
              "tab" in it ? (
                <button key={it.tab} type="button" className={current.kind === "workouts" && current.tab === it.tab ? "side-menu__item side-menu__item--on" : "side-menu__item"} onClick={() => pick({ kind: "workouts", tab: it.tab })}>
                  {it.label}
                </button>
              ) : (
                <button key={it.id} type="button" className={isScreen(it.id) ? "side-menu__item side-menu__item--on" : "side-menu__item"} onClick={() => pick({ kind: "screen", id: it.id })}>
                  {it.label}
                </button>
              ),
            )}
          </div>
        ))}

        <p className="side-menu__label">Settings</p>
        {SETTINGS_ITEMS.map((s) => (
          <button key={s.section} type="button" className="side-menu__item" onClick={() => pick({ kind: "settings", section: s.section })}>
            {s.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
