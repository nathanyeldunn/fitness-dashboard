import { IconMenu } from "./icons";

interface Props {
  title: string;
  subtitle?: string;
  onOpenSettings: () => void;
}

/** Screen-title row shared by Home and Workouts — big bold title + optional subtitle on the left, the ☰ button that opens the side menu on the right, in one row (REDESIGN-strong.md §2). */
export function PageHeader({ title, subtitle, onOpenSettings }: Props) {
  return (
    <div className="page-header">
      <div className="page-header__text">
        <h1>{title}</h1>
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      <button type="button" className="page-header__menu-btn" aria-label="Settings" onClick={onOpenSettings}>
        <IconMenu width={22} height={22} />
      </button>
    </div>
  );
}
