import { platesPerSide, type PlateSize } from "../lib/strength";

const PLATE_LOOK: Record<PlateSize, { h: number; t: number; o: number }> = {
  45: { h: 46, t: 8, o: 1 },
  25: { h: 36, t: 6.5, o: 0.78 },
  10: { h: 26, t: 5, o: 0.58 },
  5: { h: 19, t: 4, o: 0.42 },
  2.5: { h: 14, t: 3, o: 0.3 },
};

const SLEEVE_ROOM = 58;
const GAP = 1.5;

export function Barbell({ weight, color, label }: { weight: number; color: string; label: string }) {
  const plates = platesPerSide(weight);
  const natural = plates.reduce((s, p) => s + PLATE_LOOK[p].t + GAP, 0);
  const squeeze = natural > SLEEVE_ROOM ? SLEEVE_ROOM / natural : 1;
  let x = 64;
  const rects = plates.flatMap((p, i) => {
    const look = PLATE_LOOK[p];
    const t = look.t * squeeze;
    const y = 28 - look.h / 2;
    const left = x - t;
    x -= t + GAP * squeeze;
    return [
      <rect key={`l${i}`} x={left} y={y} width={t} height={look.h} rx={1.5} fill={color} fillOpacity={look.o} />,
      <rect key={`r${i}`} x={270 - left - t} y={y} width={t} height={look.h} rx={1.5} fill={color} fillOpacity={look.o} />,
    ];
  });
  return (
    <svg viewBox="0 0 270 54" className="barbell" role="img" aria-label={`${label} barbell loaded to ${weight} pounds`}>
      <rect x={4} y={26} width={262} height={4} rx={2} fill="var(--text-disabled)" />
      <rect x={127} y={22} width={16} height={12} rx={2} fill="var(--surface-raised)" />
      {rects}
    </svg>
  );
}
