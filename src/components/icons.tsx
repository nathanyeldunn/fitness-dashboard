import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base: IconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

export function IconGoals(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconTrends(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 19V5" />
      <path d="M3.5 19h17" />
      <path d="M7 15.5l3.5-4 3 2.5L18.5 8" />
    </svg>
  );
}

/* Filled silhouettes, not the shared stroked `base` — legible at the ~11px
 * calendar-badge size the outlined nav icons above were never meant for. */
export function IconDumbbell(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <rect x="1" y="10" width="3" height="4" rx="1" />
      <rect x="4.5" y="8" width="2.5" height="8" rx="1" />
      <rect x="7.5" y="11" width="9" height="2" rx="1" />
      <rect x="17" y="8" width="2.5" height="8" rx="1" />
      <rect x="20" y="10" width="3" height="4" rx="1" />
    </svg>
  );
}

export function IconHeart(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 20S3.5 15 3.5 9.2A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.5 2.2C20.5 15 12 20 12 20Z" />
    </svg>
  );
}

export function IconSauna(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M7 4c-2 2.5 2 4.5 0 7s0 4 0 4M12 4c-2 2.5 2 4.5 0 7s0 4 0 4M17 4c-2 2.5 2 4.5 0 7s0 4 0 4M4 20h16" />
    </svg>
  );
}

export function IconBell(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8ZM10 20.5a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

export function IconFlame(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.5 1.2-4 2.5-5 0 2 1 3 2 3 0-3-.5-6 1.5-9Z" />
    </svg>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M20 14.2A8.5 8.5 0 1 1 9.8 4a6.7 6.7 0 0 0 10.2 10.2Z" />
    </svg>
  );
}

export function IconTrophy(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M6 4h12v3.5a6 6 0 0 1-12 0Z" />
      <rect x="11" y="13" width="2" height="4" />
      <rect x="8" y="18" width="8" height="2" rx="1" />
    </svg>
  );
}

export function IconMenu(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 6.5h16" />
      <path d="M4 12h16" />
      <path d="M4 17.5h16" />
    </svg>
  );
}

export function IconX(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </svg>
  );
}

export function IconChevronLeft(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <polyline points="15,6 9,12 15,18" />
    </svg>
  );
}

export function IconLink(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 17l6-10M6 15l-2 2a3.5 3.5 0 0 0 5 5l2-2M18 9l2-2a3.5 3.5 0 0 0-5-5l-2 2" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

export function IconCalendarCheck(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" />
    </svg>
  );
}

export function IconUtensils(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 3v5a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17.5 21V3c-2.5 1.5-3.5 4.5-3.5 9h3.5" />
    </svg>
  );
}

export function IconBars(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 20v-6h3.5v6zM10.25 20V9h3.5v11zM16.5 20V4H20v16z" />
    </svg>
  );
}

export function IconPerson(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M5 20.5c0-4 3-6.5 7-6.5s7 2.5 7 6.5z" />
    </svg>
  );
}

export function IconSettings(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base} strokeWidth={3} {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** A trophy not won: the 1RM test that set no new max. */
export function IconTrophyDotted(props: IconProps) {
  return (
    <svg {...base} strokeWidth={2.4} strokeDasharray="0 3.5" {...props}>
      <path d="M5.5 4h13v4a6.500 6.500 0 0 1-13 0Z" />
      <path d="M12 14.500v5.500M8.500 20h7" />
    </svg>
  );
}
