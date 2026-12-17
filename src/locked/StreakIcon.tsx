import { IconFlame, IconTrophy } from "../components/icons";
import { streakTier } from "../lib/lockedInStreak";

/** Nothing for the first week, then a flame, then a trophy past a month. */
export function StreakIcon({ days, size }: { days: number; size: number }) {
  const tier = streakTier(days);
  if (tier === "blue") return null;
  const Icon = tier === "gold" ? IconTrophy : IconFlame;
  return <Icon width={size} height={size} />;
}
