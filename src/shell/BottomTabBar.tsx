import { SECTIONS, type SectionId } from "./nav";
import { SECTION_ICONS } from "./sectionIcons";

interface Props {
  active: SectionId | null;
  onSelect: (id: SectionId) => void;
}

export function BottomTabBar({ active, onSelect }: Props) {
  return (
    <nav className="tabbar" aria-label="Main">
      {SECTIONS.map((s) => {
        const Icon = SECTION_ICONS[s.id];
        const on = active === s.id;
        return (
          <button key={s.id} type="button" className={on ? "tabbar__tab tabbar__tab--on" : "tabbar__tab"} aria-current={on ? "page" : undefined} onClick={() => onSelect(s.id)}>
            <Icon width={24} height={24} />
            <span>{s.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
