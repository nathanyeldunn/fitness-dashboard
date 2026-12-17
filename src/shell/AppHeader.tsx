import { IconCalendar, IconMenu } from "../components/icons";
import type { NextActionRoute } from "../lib/dailyStatus/nextAction";
import { Bell } from "./Bell";
import { Logo } from "./Logo";

interface Props {
  onOpenCalendar: () => void;
  onOpenMenu: () => void;
  /** Follows a notification to where it is logged. */
  onAction: (route: NextActionRoute) => void;
}

/** Brand row on the five main screens. */
export function AppHeader({ onOpenCalendar, onOpenMenu, onAction }: Props) {
  return (
    <header className="app-header">
      <div className="app-header__brand">
        <Logo />
        <div>
          <p className="app-header__name">Locked-In</p>
          <p className="app-header__tag">Fitness Tracker</p>
        </div>
      </div>
      <Bell onAction={onAction} />
      <button type="button" className="app-header__btn" aria-label="Calendar" onClick={onOpenCalendar}>
        <IconCalendar width={24} height={24} />
      </button>
      <button type="button" className="app-header__btn" aria-label="Menu" onClick={onOpenMenu}>
        <IconMenu width={26} height={26} />
      </button>
    </header>
  );
}
