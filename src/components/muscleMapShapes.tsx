import type { Standing, Subgroup } from "../lib/muscles";

export const FILL: Record<Standing, string> = {
  ahead: "var(--success)",
  even: "var(--accent)",
  lagging: "var(--danger)",
  none: "var(--surface)",
};

const SIL_HALF = "M38 38 Q60 31 82 38 Q80 70 74 104 Q60 110 46 104 Q40 70 38 38Z";
const SIL_ARM = "M37 40 Q27 42 26 60 Q24 80 26 86 Q21 102 20 116 Q22 121 28 119 Q33 104 35 90 Q38 78 39 62 Q40 48 37 40Z";
const SIL_LEG = "M43 116 Q36 140 42 162 Q39 186 44 214 L55 214 Q58 186 57 164 Q60 140 58 118Z";

export interface Shape {
  sub: Subgroup;
  d: string;
  mirror: boolean;
}

/** Each path is drawn for the figure's left side; `mirror` also draws its right-side twin. */
export const FRONT: Shape[] = [
  { sub: "sideDelts", d: "M37 40 Q29 41 28 54 Q30 59 34 58 Q35 48 37 40Z", mirror: true },
  { sub: "frontDelts", d: "M37 40 Q42 42 42 50 Q41 57 35 59 Q35 48 37 40Z", mirror: true },
  { sub: "chest", d: "M42 44 Q52 41 60 46 L60 63 Q50 69 43 61 Q40 53 42 44Z", mirror: true },
  { sub: "obliques", d: "M42 66 Q42 86 47 101 L52 99 L52 68 Q47 66 42 66Z", mirror: true },
  { sub: "abs", d: "M52 67 L68 67 Q69 86 67 100 Q60 105 53 100 Q51 86 52 67Z", mirror: false },
  { sub: "biceps", d: "M29 58 Q27 69 29 80 L36 80 Q39 69 37 58 Q33 54 29 58Z", mirror: true },
  { sub: "forearms", d: "M26 87 Q22 102 21 115 L27 117 Q32 103 34 91Z", mirror: true },
  { sub: "quads", d: "M44 121 Q39 142 43 161 L57 161 Q58 141 58 124Z", mirror: true },
  { sub: "calves", d: "M44 167 Q41 186 45 206 L54 206 Q57 186 56 167Z", mirror: true },
];

export const BACK: Shape[] = [
  { sub: "rearDelts", d: "M37 40 Q29 41 28 54 Q32 63 40 57 Q43 47 40 41Z", mirror: true },
  { sub: "lats", d: "M41 58 Q42 80 48 97 L59 95 L59 68 Q47 68 41 58Z", mirror: true },
  { sub: "traps", d: "M60 34 Q46 38 40 44 Q50 57 60 64 Q70 57 80 44 Q74 38 60 34Z", mirror: false },
  { sub: "lowBack", d: "M52 91 L68 91 L67 105 L53 105Z", mirror: false },
  { sub: "triceps", d: "M29 58 Q27 69 29 80 L36 80 Q39 69 37 58 Q33 54 29 58Z", mirror: true },
  { sub: "forearms", d: "M26 87 Q22 102 21 115 L27 117 Q32 103 34 91Z", mirror: true },
  { sub: "glutes", d: "M43 107 Q40 124 52 129 Q60 126 60 112 Q52 104 43 107Z", mirror: true },
  { sub: "hamstrings", d: "M44 131 Q40 147 44 163 L57 163 Q58 147 58 131Z", mirror: true },
  { sub: "calves", d: "M44 167 Q38 184 44 207 L55 207 Q58 186 56 167Z", mirror: true },
];

export function fmt(v: number | null): string {
  return v === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

export function Silhouette({ ox, fill = "var(--surface)", stroke = "var(--surface-raised)" }: { ox: number; fill?: string; stroke?: string }) {
  const mirror = "translate(120 0) scale(-1 1)";
  return (
    <g transform={`translate(${ox} 0)`} fill={fill} stroke={stroke} strokeWidth="1">
      <ellipse cx="60" cy="17" rx="9" ry="11" />
      <rect x="55" y="26" width="10" height="9" rx="3" />
      <path d={SIL_HALF} />
      <path d={SIL_ARM} />
      <path d={SIL_ARM} transform={mirror} />
      <path d="M44 104 Q60 112 76 104 L79 120 Q60 128 41 120Z" />
      <path d={SIL_LEG} />
      <path d={SIL_LEG} transform={mirror} />
    </g>
  );
}
