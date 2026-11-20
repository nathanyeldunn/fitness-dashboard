import { useEffect, useState } from "react";
import { IconX } from "./icons";
import type { SettingsSection } from "./SettingsView";
import type { WorkoutsTab } from "./WorkoutsView";

export type MenuTarget =
  | { kind: "home" }
  | { kind: "screen"; id: string }
  | { kind: "workouts"; tab: WorkoutsTab }
  | { kind: "settings"; section: SettingsSection };

/** Every widget expanded view, in the order the menu lists them. Ids match HomeView's `expanded` values. */
const SCREENS: { id: string; label: string }[] = [
  { id: "today-workout", label: "Today's workout" },
  { id: "calendar", label: "Calendar" },
  { id: "weekly-training", label: "Weekly training" },
  { id: "weekly-volume", label: "Weekly volume" },
  { id: "protein", label: "Protein and food log" },
  { id: "water", label: "Water" },
  { id: "supplements", label: "Supplements" },
  { id: "micronutrients", label: "Micronutrients" },
  { id: "bodyweight", label: "Bodyweight" },
  { id: "body-map", label: "Body map" },
  { id: "one-rep-max", label: "1RMs" },
  { id: "club", label: "1000 lb club" },
  { id: "strength-score", label: "Strength score" },
  { id: "streak", label: "Streak and PRs" },
  { id: "trends", label: "Trends" },
];

const WORKOUT_ITEMS: { tab: WorkoutsTab; label: string }[] = [
  { tab: "workouts", label: "History" },
  { tab: "exercises", label: "Exercises" },
  { tab: "templates", label: "Templates" },
  { tab: "plans", label: "Plans" },
];

const SETTINGS_ITEMS: { section: Exclude<SettingsSection, "home">; label: string }[] = [
  { section: "goals", label: "Daily and weekly goals" },
  { section: "trainingMaxes", label: "Training maxes" },
  { section: "tdee", label: "TDEE settings" },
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

        <button type="button" className={current.kind === "home" ? "side-menu__item side-menu__item--on" : "side-menu__item"} onClick={() => pick({ kind: "home" })}>
          Home
        </button>

        <p className="side-menu__label">Screens</p>
        {SCREENS.map((s) => (
          <button key={s.id} type="button" className={isScreen(s.id) ? "side-menu__item side-menu__item--on" : "side-menu__item"} onClick={() => pick({ kind: "screen", id: s.id })}>
            {s.label}
          </button>
        ))}

        <p className="side-menu__label">Workouts</p>
        {WORKOUT_ITEMS.map((w) => (
          <button key={w.tab} type="button" className={current.kind === "workouts" && current.tab === w.tab ? "side-menu__item side-menu__item--on" : "side-menu__item"} onClick={() => pick({ kind: "workouts", tab: w.tab })}>
            {w.label}
          </button>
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
