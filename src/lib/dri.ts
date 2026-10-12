/**
 * National Academies Dietary Reference Intakes (adults 19+), looked up by sex
 * and age band plus a smoker flag. Flat published numbers — never scaled by
 * body weight. Pregnancy/lactation are not modeled (stubbed false).
 */
import type { MicroKey } from "./micronutrients";

export type DriSex = "male" | "female";
export type TargetKind = "RDA" | "AI";

export interface DriProfile {
  sex: DriSex;
  ageYears: number;
  smoker: boolean;
}

export interface DriTarget {
  target: number;
  kind: TargetKind;
  /** Tolerable Upper Intake Level in the same unit as target, if one is published. */
  ul: number | null;
  /** UL applies only to supplements/fortification (or a specific form), so food intake alone must not trip it. */
  ulSupplementalOnly: boolean;
  /** Sodium only: Chronic Disease Risk Reduction cap to stay under (not a UL). */
  cdrr?: number;
}

export type AgeBand = "19-30" | "31-50" | "51-70" | "71+";

export function ageBand(ageYears: number): AgeBand | null {
  if (ageYears < 19) return null;
  if (ageYears <= 30) return "19-30";
  if (ageYears <= 50) return "31-50";
  if (ageYears <= 70) return "51-70";
  return "71+";
}

const t = (target: number, kind: TargetKind, ul: number | null = null, ulSupplementalOnly = false): DriTarget => ({
  target,
  kind,
  ul,
  ulSupplementalOnly,
});

/** Returns the DRI for every tracked nutrient, or null if the age is under 19 (not covered). Folate is targeted on the DFE row. */
export function getDriTargets(profile: DriProfile): Partial<Record<MicroKey, DriTarget>> | null {
  const band = ageBand(profile.ageYears);
  if (!band) return null;
  const m = profile.sex === "male";
  const older = band === "51-70" || band === "71+";
  const early = band === "19-30";

  const targets: Partial<Record<MicroKey, DriTarget>> = {
    // Preformed vitamin A only; carotenoids in food don't count toward the UL.
    vitaminARae: t(m ? 900 : 700, "RDA", 3000, true),
    vitaminC: t((m ? 90 : 75) + (profile.smoker ? 35 : 0), "RDA", 2000),
    vitaminD: t(band === "71+" ? 20 : 15, "RDA", 100),
    // UL is for supplemental alpha-tocopherol.
    vitaminE: t(15, "RDA", 1000, true),
    vitaminK: t(m ? 120 : 90, "AI"),
    thiamin: t(m ? 1.2 : 1.1, "RDA"),
    riboflavin: t(m ? 1.3 : 1.1, "RDA"),
    // UL is for supplemental/fortificant niacin.
    niacin: t(m ? 16 : 14, "RDA", 35, true),
    vitaminB6: t(older ? (m ? 1.7 : 1.5) : 1.3, "RDA", 100),
    // UL is for folic acid from supplements/fortified food only.
    folateDfe: t(400, "RDA", 1000, true),
    vitaminB12: t(2.4, "RDA"),
    choline: t(m ? 550 : 425, "AI", 3500),
    calcium: t(
      (m ? band === "71+" : older) ? 1200 : 1000,
      "RDA",
      older ? 2000 : 2500,
    ),
    copper: t(0.9, "RDA", 10), // mg (adults 19+: RDA 0.9 mg = 900 mcg, UL 10 mg)
    iron: t(m || older ? 8 : 18, "RDA", 45),
    // UL is for magnesium from supplements/pharmacologic agents, not food.
    magnesium: t(m ? (early ? 400 : 420) : early ? 310 : 320, "RDA", 350, true),
    phosphorus: t(700, "RDA", band === "71+" ? 3000 : 4000),
    potassium: t(m ? 3400 : 2600, "AI"),
    selenium: t(55, "RDA", 400),
    zinc: t(m ? 11 : 8, "RDA", 40),
    sodium: { ...t(1500, "AI"), cdrr: 2300 },
  };
  // Total folate (1177) has no DRI of its own; percent is computed on folateDfe.
  return targets;
}
