import type { WorkoutsTab } from "../components/WorkoutsView";
import { IconSettings } from "../components/icons";
import { Logo } from "./Logo";
import { SECTIONS, type SectionId } from "./nav";
import { SECTION_ICONS } from "./sectionIcons";

const LIBRARY: { tab: WorkoutsTab; label: string }[] = [
  { tab: "workouts", label: "History" },
  { tab: "exercises", label: "Exercises" },
  { tab: "templates", label: "Templates" },
  { tab: "plans", label: "Plans" },
];

interface Props {
  active: SectionId | null;
  activeLibrary: WorkoutsTab | null;
  settingsActive: boolean;
  onSelect: (id: SectionId) => void;
  onOpenLibrary: (tab: WorkoutsTab) => void;
  onOpenSettings: () => void;
}

const cls = (on: boolean) => (on ? "sidebar__item sidebar__item--on" : "sidebar__item");

/** Left navigation on wide screens (mockup #1); hidden on phones. */
export function Sidebar({ active, activeLibrary, settingsActive, onSelect, onOpenLibrary, onOpenSettings }: Props) {
  return (
    <nav className="sidebar" aria-label="Sidebar">
      <div className="sidebar__brand">
        <Logo />
        <div>
          <p className="app-header__name">Locked-In</p>
          <p className="app-header__tag">Fitness</p>
        </div>
      </div>
      {SECTIONS.map((s) => {
        const Icon = SECTION_ICONS[s.id];
        return (
          <button key={s.id} type="button" className={cls(active === s.id)} onClick={() => onSelect(s.id)}>
            <Icon width={22} height={22} />
            {s.label}
          </button>
        );
      })}
      <p className="sidebar__label">Library</p>
      {LIBRARY.map((l) => (
        <button key={l.tab} type="button" className={cls(activeLibrary === l.tab)} onClick={() => onOpenLibrary(l.tab)}>
          {l.label}
        </button>
      ))}
      <button type="button" className={cls(settingsActive)} onClick={onOpenSettings}>
        <IconSettings width={22} height={22} />
        Settings
      </button>
    </nav>
  );
}
