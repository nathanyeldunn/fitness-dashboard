import { IconCalendar, IconMenu } from "../components/icons";
import { Logo } from "./Logo";

interface Props {
  onOpenCalendar: () => void;
  onOpenMenu: () => void;
}

/** Brand row on the five main screens. */
export function AppHeader({ onOpenCalendar, onOpenMenu }: Props) {
  return (
    <header className="app-header">
      <div className="app-header__brand">
        <Logo />
        <div>
          <p className="app-header__name">Locked-In</p>
          <p className="app-header__tag">Fitness Calendar</p>
        </div>
      </div>
      <button type="button" className="app-header__btn" aria-label="Calendar" onClick={onOpenCalendar}>
        <IconCalendar width={24} height={24} />
      </button>
      <button type="button" className="app-header__btn" aria-label="Menu" onClick={onOpenMenu}>
        <IconMenu width={26} height={26} />
      </button>
    </header>
  );
}
