import type { MicroAmounts, MicroValues } from "../micronutrients";
// Confirmed data model — records here only ever get created through the
// explicit "Confirm & Import" action, never during parsing/detection.

export interface PlanRecord {
  id: string;
  name: string;
  sourceFileName: string;
  sourceSheetName: string;
  importedAt: string;
}

export interface WeekRecord {
  id: string;
  planId: string;
  order: number;
  label: string;
  description: string | null;
}

export interface DayRecord {
  id: string;
  planId: string;
  weekId: string;
  order: number;
  label: string;
  kind: "training" | "rest";
  /** Human-readable "Plan / Week / Day" identifier, generated at import time. */
  displayId: string;
  /**
   * A frozen copy holding an earlier attempt's logged sets, made when the day
   * was reopened (see startPlanFromDay). History still reads it; anything
   * that lists a plan's days must leave it out.
   */
  archived?: boolean;
}

/**
 * How a set is measured. "weightReps" (the default) covers the vast majority
 * of exercises; "timed" is for static holds (planks, L-sits) where the
 * performed value is a duration, not a rep count; "assisted" is for
 * band/machine-assisted lifts (assisted pull-ups, assisted dips) where the
 * logged weight is the assistance load working against you, not added load.
 * Per-exercise and manually toggled — never auto-detected by name, consistent
 * with never inferring workout structure.
 */
export type ExerciseSetType = "weightReps" | "timed" | "assisted" | "repsOnly";

export interface ExerciseRecord {
  id: string;
  dayId: string;
  order: number;
  /**
   * The exercise's title — as parsed from the spreadsheet at import time, but
   * freely user-editable afterward (e.g. renaming "Back Squat (Pause)" to
   * "Back Squat" so it pools with the rest of that lift's history). This is
   * the exact string Progressive Overload and "last time you did this" match
   * on, so renaming it changes which sessions it groups with going forward.
   */
  name: string;
  /**
   * Free-text, user-entered only — e.g. "Pause", "Deficit", "Close-grip".
   * Never guessed or auto-filled by the app; purely a label shown alongside
   * the title so a renamed exercise keeps a record of what made it distinct.
   * Not used for any matching or grouping.
   */
  variation: string | null;
  warmupSets: string | null;
  workingSets: string | null;
  reps: string | null;
  load: string | null;
  percent1RM: string | null;
  rpe: string | null;
  rest: string | null;
  notes: string | null;
  /** Marks this exercise as a 1RM test for its training block (Epley-formula baseline updates land with the Intra-workout view). */
  isOneRepMaxTest: boolean;
  /**
   * Which lift's training max this exercise's %1RM column (or 1RM test)
   * scales against. Null means "use name-based auto-detection" (see
   * detectCanonicalLift). "none" explicitly suppresses auto-detection —
   * e.g. a variation whose name happens to match but shouldn't scale off
   * that lift. A specific lift explicitly points this exercise at it — e.g.
   * "Block Pull" scaling off the deadlift max despite not matching by name.
   */
  canonicalLiftOverride: CanonicalLift | "none" | null;
  setType: ExerciseSetType;
}

/**
 * What kind of set a logged row is. "working" is the default/original
 * behavior (every row was implicitly a working set before this field
 * existed) — a record from before this field was added has no `setRole` at
 * all, and every reader treats that as `"working"`, so old history's Strength
 * Index numbers don't change. "dropSet" counts toward Strength Index exactly
 * like "working"; "warmup" is excluded from it.
 */
export type PerformedSetRole = "warmup" | "working" | "dropSet";

export interface PerformedSetRecord {
  id: string;
  exerciseId: string;
  /** 1-indexed row position among this exercise's logged sets, regardless of role — not a per-role counter. */
  setNumber: number;
  /** For a "timed" exercise this holds optional added weight (bodyweight holds usually leave it blank), same field either way. */
  weight: string | null;
  /** For a "timed" exercise this holds the duration in seconds, entered as free text same as reps. */
  reps: string | null;
  /** Rated Perceived Exertion (0-10 scale), logged per set regardless of set type. Powers the Progressive Overload e1RM trend — a set with no RPE is still kept for volume load but skipped for that estimate. */
  rpe: string | null;
  setRole: PerformedSetRole;
  /**
   * Whether this set was actually done, independent of whatever values are
   * filled in — the checkmark is an explicit "I did this" toggle, not derived
   * from weight+reps being present. A record from before this field existed
   * has no value at all; every reader treats missing as `true` (every
   * historical logged set was implicitly "done" under the old model), so old
   * history's Strength Index numbers don't retroactively vanish.
   */
  completed?: boolean;
  updatedAt: string;
}

export type CanonicalLift = "squat" | "bench" | "deadlift" | "ohp";

/**
 * Append-only history of training-max values, whichever lift and however they
 * originated. Never read directly for a plan's live %1RM math — that always
 * goes through PlanStartingMaxRecord instead, so a value logged here (e.g.
 * from an Epley calc mid-plan) never changes the plan it came from, only
 * whichever plan is set up next.
 */
export interface TrainingMaxRecord {
  id: string;
  lift: CanonicalLift;
  value: number;
  source: "manual" | "epley";
  sourcePlanId: string | null;
  sourceDayId: string | null;
  sourceExerciseId: string | null;
  createdAt: string;
}

/** The fixed training max a specific plan's %1RM cells calculate against for its whole duration. */
export interface PlanStartingMaxRecord {
  id: string;
  planId: string;
  lift: CanonicalLift;
  value: number;
  createdAt: string;
}

/** Places one imported plan onto the calendar starting at a date. */
export interface PlanScheduleRecord {
  id: string;
  planId: string;
  startDate: string;
  /** Sequence among placed plans, for chaining "what comes next." */
  order: number;
  /**
   * 0=Sun..6=Sat, in priority order. Empty = rest days stay wherever the
   * plan's own spreadsheet order puts them. Non-empty pins rest days to
   * these weekdays each week, sliding training days (in their original
   * relative order) into the remaining slots.
   */
  restWeekdays: number[];
}

/** One DayRecord's placement on the calendar, generated by a PlanScheduleRecord. */
export interface CalendarDayRecord {
  id: string;
  planScheduleId: string;
  dayId: string;
  scheduledDate: string;
  status: "scheduled" | "completed" | "missed" | "skipped";
  /** True once this specific day's date was set by hand (see moveCalendarDay) — a later rest-day recompute leaves it alone rather than silently overwriting the manual placement. */
  manuallyMoved: boolean;
  /**
   * Timestamp of the most recent time this day's "Finish" button was tapped —
   * paired with the derived session-start time (earliest logged set that day)
   * to compute a workout's duration for the History feed. Null until the
   * first "Finish" tap; a day completed before this field existed has none
   * and simply shows no duration rather than a guessed one.
   */
  endedAt?: string | null;
}

/** Singleton (id: "singleton"). Calendar-wide defaults, independent of any one plan. */
export interface CalendarSettingsRecord {
  id: string;
  defaultRestWeekdays: number[];
  /** Planned sessions per week, keyed by the week's Sunday (see getWeekTargets). */
  weekTargets?: Record<string, number>;
}

/**
 * A per-date "this day is a rest day" marker the user set by hand, independent
 * of any plan's own rest days. id is the ISO date itself (at most one per day).
 * A date carrying one renders as rest even when a scheduled training day still
 * sits on it — the workout stays reachable/movable from the day panel until the
 * user relocates it.
 */
export interface ManualRestDayRecord {
  id: string;
  date: string;
  createdAt: string;
}

/**
 * A workout built by hand in the app rather than parsed from a spreadsheet.
 * At most one per date (id is random, date is uniquely indexed). When the date
 * also has a scheduled plan day, this overrides it in the UI but the scheduled
 * day stays one tap away. A "completed" custom workout counts toward calendar
 * completion and the weekly training-frequency goal exactly like a plan day.
 */
export interface CustomWorkoutRecord {
  id: string;
  date: string;
  title: string;
  status: "in_progress" | "completed";
  createdAt: string;
  /** Same "last Finish tap" timestamp as CalendarDayRecord.endedAt, paired with createdAt as this workout's session start for the History feed's duration. Cleared back to null if toggled back to "in_progress". */
  endedAt?: string | null;
  /** Set when this workout was created from a saved template. Absent/null = built from scratch. The name is a snapshot, so renaming or deleting the template never changes it. */
  templateId?: string | null;
  templateName?: string | null;
  /** True from the moment a template is assigned to a date until the workout is first opened, so createdAt (the session start for the elapsed clock and History duration) is reset to the real start instead of the assignment time. */
  fromTemplateUnopened?: boolean;
  /** When true, finishing this workout does NOT also mark the date's scheduled plan day complete — the user chose to keep both. */
  keepPlanDay?: boolean;
}

/**
 * One exercise inside a CustomWorkoutRecord. Structurally close to
 * ExerciseRecord (so it renders in the same card) but every prescribed field
 * is user-entered and optional, and canonicalLift is an explicit choice rather
 * than a name-detection override. Performed sets reuse PerformedSetRecord keyed
 * by this record's id.
 */
export interface CustomExerciseRecord {
  id: string;
  customWorkoutId: string;
  order: number;
  name: string;
  /** Free-text, user-entered only — same purely-cosmetic field as ExerciseRecord.variation; never guessed and never used for matching. */
  variation: string | null;
  setType: ExerciseSetType;
  isOneRepMaxTest: boolean;
  /** Which lift's current training max this exercise's %1RM scales against. Null = not tied to a max. */
  canonicalLift: CanonicalLift | null;
  notes: string | null;
  warmupSets: string | null;
  workingSets: string | null;
  reps: string | null;
  load: string | null;
  percent1RM: string | null;
  rpe: string | null;
  rest: string | null;
}

/** A manually entered recipe — macros are per serving, calculated by hand by the user. Editable anytime. */
export interface RecipeRecord {
  /** Other things to call it in "Describe a meal", comma separated. */
  nicknames?: string;
  id: string;
  name: string;
  proteinPerServing: number;
  caloriesPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  /** Batch size this recipe's macros were divided from via the ingredient builder (see RecipeIngredientRecord). Null for recipes entered as flat per-serving macros, which have no batch concept. */
  servings: number | null;
  createdAt: string;
  /** Per-serving micronutrients derived from the ingredients (see computeRecipeMicros). Absent until computed. */
  micros?: RecipeMicrosRecord;
}

export interface RecipeMicrosRecord {
  /** Per serving. A nutrient no ingredient had data for stays null. */
  values: MicroValues;
  ingredientsWithData: number;
  ingredientCount: number;
  computedAt: string;
}

interface RecipeIngredientBase {
  id: string;
  recipeId: string;
  description: string;
  /** Preserves add-order for display; doesn't affect the computed totals. */
  sortOrder: number;
}

/**
 * One ingredient sourced from a USDA search-and-confirm. Keeps the per-100g
 * macros and the confirmed quantity/unit separately (rather than only the
 * final computed macros) so re-opening the recipe later lets the user adjust
 * just the quantity (e.g. "3 eggs" -> "4 eggs") without re-searching.
 */
export interface UsdaRecipeIngredientRecord extends RecipeIngredientBase {
  source: "usda";
  fdcId: string;
  quantity: number;
  unitLabel: string;
  gramsPerUnit: number;
  proteinPer100g: number;
  caloriesPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

/** One ingredient entered by hand (not in USDA, e.g. a specific protein powder) — macros are absolute for the stated amountLabel, not per-100g, since there's no database record to scale against. */
export interface ManualRecipeIngredientRecord extends RecipeIngredientBase {
  source: "manual";
  amountLabel: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  /** Optional label values for the whole stated amount (e.g. what one scoop contains), in DRI units. */
  micros?: MicroAmounts;
}

/**
 * A saved recipe used as an ingredient. Per-serving macros/micros are a snapshot taken when the parent
 * was saved, so later edits to the sub-recipe never change the parent until the parent is re-saved.
 */
export interface SubRecipeIngredientRecord extends RecipeIngredientBase {
  source: "recipe";
  subRecipeId: string;
  /** How many servings of the sub-recipe go into this batch. */
  servings: number;
  proteinPerServing: number;
  caloriesPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  /** Sub-recipe's per-serving micros at snapshot time; absent when it had none. */
  micros?: MicroValues;
}

export type RecipeIngredientRecord = UsdaRecipeIngredientRecord | ManualRecipeIngredientRecord | SubRecipeIngredientRecord;

/**
 * Which meal an entry was logged under. "other" only ever appears on entries
 * logged before this field existed — a real log action always picks one of
 * the first four; it exists purely so old history still buckets somewhere
 * instead of vanishing from a meal-grouped view.
 */
export type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "other";

/**
 * One logged food entry for a day. The macro fields are a snapshot of the
 * recipe's per-serving values at the moment it was logged — not a live
 * reference — so editing or deleting the source recipe later never changes
 * an already-logged day's totals. recipeId is null for a quick-lookup food
 * logged directly (USDA/Open Food Facts) that wasn't saved as a recipe.
 */
export interface FoodLogEntryRecord {
  /** Micronutrient snapshot — absent on entries that have none (recipes, entries logged before this existed). Counts as unknown in rollups, never as zero. */
  micros?: FoodLogMicrosRecord;
  id: string;
  recipeId: string | null;
  recipeName: string;
  proteinPerServing: number;
  caloriesPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  servings: number;
  mealType: MealType;
  loggedDate: string;
  loggedAt: string;
}

/**
 * Micronutrients for one logged USDA food, scaled to the amount eaten and
 * then divided by the entry's servings, so (like the macro fields) the value
 * here is "per serving" and rollups multiply by `servings`. Null = unknown.
 */
export interface FoodLogMicrosRecord {
  /** Null for entries derived from a saved recipe (dataType "Recipe"). */
  fdcId: string | null;
  dataType: string;
  /** Null for recipe-derived entries, which are already per serving. */
  gramsEaten: number | null;
  /** Grams the cached nutrient values are expressed per (100 for every FDC data type). Null for recipe-derived entries. */
  basisAmountG: number | null;
  /** Recipe-derived only: how many of the recipe's ingredients contributed micronutrient data. */
  coverage?: { withData: number; total: number };
  /** True when grams eaten couldn't be established, so `values` is all null. */
  incomplete: boolean;
  values: MicroValues;
}

/** Full /food/{fdcId} profile cached by FDC id so repeat logs never refetch. Nutrient values are per 100 g. */
export interface UsdaFoodCacheRecord {
  id: string;
  fdcId: string;
  dataType: string;
  description: string;
  brand: string | null;
  servingSize: number | null;
  servingSizeUnit: string | null;
  householdServingFullText: string | null;
  foodPortions: { gramWeight?: number; amount?: number; modifier?: string; portionDescription?: string }[];
  nutrientsPer100g: MicroValues;
  fetchedAt: string;
}

/**
 * A food the user entered by hand from a label. Macros are exactly what was typed, expressed on `basis`:
 * "per100g" (per 100 g) or "perServing" (per one serving). `servingGrams` is optional; when present a
 * per-serving food can also be logged by weight, and a per-100g food gets a serving unit. A per-serving
 * food with no `servingGrams` is "serving only" (logged by count, never by weight).
 */
export interface CustomFoodRecord {
  /** Other things to call it in "Describe a meal", comma separated. */
  nicknames?: string;
  id: string;
  name: string;
  basis: "per100g" | "perServing";
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  /** Optional label for one serving (e.g. "1 scoop"). Defaults to "serving". */
  servingLabel: string | null;
  /** Optional grams in one serving. */
  servingGrams: number | null;
  createdAt: string;
}

/**
 * The user's confirmed match for a normalized search phrase (the parsed `search_query`, raw/cooked
 * included). Reused on later lookups so neither the USDA search nor the model pick runs again.
 * Custom/recipe refs resolve live by id; the macro snapshot only backs USDA matches so they work offline.
 */
export interface FoodMatchRecord {
  /** Normalized search phrase. */
  key: string;
  source: "usda" | "off" | "custom" | "recipe" | "web";
  /** FDC id, Open Food Facts barcode, custom food id or recipe id. */
  refId: string;
  description: string;
  brand: string | null;
  /** USDA matches only: per-100 g macros at confirm time, so the match works offline. Custom foods and recipes resolve live by id. */
  per100g?: { protein: number; calories: number; carbs: number; fat: number };
  /** Open Food Facts matches only: what the search result carried, so the match works offline. */
  off?: { servingGrams: number | null; servingLabel: string | null; micros: MicroValues };
  /** Web matches only: the published per-serving numbers and their source, so the item isn't searched again. */
  web?: { servingLabel: string; protein: number; calories: number; carbs: number; fat: number; sourceUrl: string; micros: Record<string, number> };
  /** Amount last logged, filled in when the next entry doesn't say one. */
  quantity?: string;
  unitLabel?: string;
  confirmedAt: string;
}

/** Singleton (id: "singleton"). Local-only nutrition settings, e.g. the user's own USDA FoodData Central API key — never checked into source. */
export interface NutritionSettingsRecord {
  id: string;
  usdaApiKey: string | null;
}

/** One day's bodyweight entry. id is the loggedDate itself (e.g. "2026-08-12") rather than a random UUID, since there's at most one entry per day — logging again the same day is a plain upsert, no separate lookup needed. */
export interface BodyWeightEntryRecord {
  id: string;
  loggedDate: string;
  weightLbs: number;
  loggedAt: string;
}

/**
 * One item in the user's editable, reusable supplement list — the
 * "recipe" equivalent for supplements. doseLabel is a free-text default
 * (e.g. "5g", "2 capsules") applied when quick-adding this item to a day's
 * log; blank when there's no fixed dose worth pre-filling.
 */
export interface SupplementRecord {
  id: string;
  name: string;
  doseLabel: string;
  order: number;
  /** What one dose contains, entered once from the label, in DRI units. Absent = nothing counted toward micronutrients. */
  micros?: MicroAmounts;
}

/**
 * One logged supplement/dose for a day. Mirrors FoodLogEntryRecord: name and
 * doseLabel are a snapshot taken at log time, so editing or deleting the
 * source SupplementRecord later never changes an already-logged day.
 * supplementId is null for a one-off dose logged without saving it to the
 * reusable list. Multiple rows per day are normal (e.g. a morning and an
 * evening creatine dose) — there's no per-entry time surfaced in the UI,
 * loggedAt exists only to order same-day entries.
 */
export interface SupplementLogEntryRecord {
  id: string;
  supplementId: string | null;
  name: string;
  doseLabel: string;
  /** Snapshot of the supplement's micros at log time. */
  micros?: MicroAmounts;
  loggedDate: string;
  loggedAt: string;
}

/** One day's water intake. Same date-keyed id pattern as BodyWeightEntryRecord — at most one entry per day, logging again is a plain upsert. Stored in ounces for finer-grained logging than the gallon-denominated goal. */
export interface WaterLogEntryRecord {
  id: string;
  loggedDate: string;
  ounces: number;
  loggedAt: string;
}

/** Singleton (id: "singleton"). User-editable personal daily/weekly targets shown and tracked against in the Goals view. */
export interface GoalSettingsRecord {
  id: string;
  proteinGoalG: number;
  carbsGoalG: number;
  fatGoalG: number;
  waterGoalGal: number;
  workoutsPerWeekGoal: number;
  /**
   * Static personal inputs for the Mifflin-St Jeor TDEE calculation — null
   * until the user fills them in via the Calories card's settings button.
   * Current weight isn't stored here; it's read live from the 7-day rolling
   * bodyweight average so the maintenance estimate stays current.
   */
  /** ISO date (YYYY-MM-DD) — stored instead of a raw age so the calculation stays accurate across birthdays without needing re-entry. */
  tdeeDateOfBirth: string | null;
  tdeeSex: "male" | "female" | null;
  tdeeHeightIn: number | null;
  tdeeActivityMultiplier: number | null;
  /** Used only for the micronutrient DRI lookup (vitamin C target +35 mg). */
  smoker: boolean;
  /** Daily Status targets (see DAILY_STATUS_SPEC.md). Records saved before these existed read the defaults. */
  sleepTargetMinH: number;
  sleepTargetMaxH: number;
  cardioMinutesGoal: number;
  cardioDaysGoal: number;
  saunaMinutesGoal: number;
  saunaDaysGoal: number;
}

/**
 * A reusable workout blueprint — structure only (no logged weights). Saved as
 * an independent copy: later edits never touch the plan day or workout it was
 * saved from, and vice versa. Starting one creates a CustomWorkoutRecord.
 */
export interface WorkoutTemplateRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** One prescribed exercise inside a template — same fields as CustomExerciseRecord minus the workout link. */
export interface TemplateExerciseRecord {
  id: string;
  templateId: string;
  order: number;
  name: string;
  variation: string | null;
  setType: ExerciseSetType;
  isOneRepMaxTest: boolean;
  canonicalLift: CanonicalLift | null;
  notes: string | null;
  warmupSets: string | null;
  workingSets: string | null;
  reps: string | null;
  load: string | null;
  percent1RM: string | null;
  rpe: string | null;
  rest: string | null;
}

/** One day slot in a custom plan block. Workouts are snapshot copies of the template / imported day they were picked from. */
export type CustomPlanSlot =
  | { kind: "rest" }
  | {
      kind: "workout";
      label: string;
      source: "template" | "imported";
      exercises: Omit<TemplateExerciseRecord, "id" | "templateId" | "order">[];
    };

/** A run of one or more weeks (7 day slots each) that repeats `repeat` times. */
export interface CustomPlanBlock {
  id: string;
  name: string;
  repeat: number;
  weeks: CustomPlanSlot[][];
}

/**
 * The editable blueprint behind a user-built plan. Saving it materializes a
 * regular PlanRecord (weeks/days/exercises) with id `planId`, so the calendar,
 * logger and history treat it exactly like an imported plan.
 */
export interface CustomPlanRecord {
  id: string;
  planId: string;
  name: string;
  blocks: CustomPlanBlock[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Auto-progression settings. Two kinds of rows share the table: id "global"
 * holds the load increment (lbs) that suggestions round to; id
 * "exercise:<normalized name>" holds one exercise's chosen method. Keyed by the
 * same trimmed/lowercased name the history lookups match on, so one choice
 * covers that exercise across every week and plan. `method: null` = use the
 * default heuristic.
 */
export interface ProgressionSettingRecord {
  id: string;
  method: "rpe" | "double" | null;
  increment: number | null;
}

/** User-confirmed muscle tag for an exercise name (lower-cased, trimmed). Same name identity as exercise history. */
export interface ExerciseMuscleTagRecord {
  key: string;
  name: string;
  primary: import("../muscles").Subgroup;
  secondary: import("../muscles").Subgroup | null;
}

/** Home widget grid sizes: small = 1x1, medium = 2x1, large = 2x2. */
export type HomeWidgetSize = "small" | "medium" | "large";

export type HomeWidgetSettingValue = string | number | boolean;

/**
 * One placed widget on Home. Holds only layout + per-instance configuration —
 * never workout/recipe data (the widget reads live from the normal tables).
 * Array order in HomeLayoutRecord.widgets is the display order.
 */
export interface HomeWidgetInstance {
  id: string;
  /** Registry id of the widget type (see components/home/registry.ts). */
  type: string;
  size: HomeWidgetSize;
  settings: Record<string, HomeWidgetSettingValue>;
  /** When true the tile swipes through `pages` (Smart Stack style). */
  paged: boolean;
  /** Page ids included when paged, in display order. */
  pages: string[];
}

/** Singleton (id: "singleton"). The Home tab's saved widget layout; empty until the user adds widgets. */
export interface HomeLayoutRecord {
  id: string;
  /** Layout from before pages existed; read as the Status page until that page is saved. */
  widgets: HomeWidgetInstance[];
  /** Set once the Status page has been saved with the redesigned default, so an older carried-over layout is not reused. */
  statusReset?: boolean;
  /** Per-page layouts (status, training, nutrition, strength, body). A page absent here has never been saved and gets its starting widgets. */
  pages?: Record<string, HomeWidgetInstance[]>;
}

/**
 * One night's sleep, keyed by the WAKE date (so an 11 PM to 7 AM night counts for the day you wake up).
 * At most one per wake date; logging again is a plain upsert. bedTime/wakeTime are local "HH:MM".
 */
export interface SleepEntryRecord {
  id: string;
  wakeDate: string;
  bedTime: string;
  wakeTime: string;
  /** Derived from bed/wake at save time; wake not after bed means the night crossed midnight. */
  durationMin: number;
  /** "Rested feeling", 1-10; null when not rated. */
  rested: number | null;
  loggedAt: string;
}

export type RecoveryKind = "cardio" | "sauna";

/** Minutes of cardio or sauna for one day. id is `${loggedDate}:${kind}`; a second session the same day adds to the total. */
export interface RecoveryEntryRecord {
  id: string;
  loggedDate: string;
  kind: RecoveryKind;
  minutes: number;
  loggedAt: string;
}

export type BodyGoalMode = "recomp" | "bulk" | "cut";

/** Dated body-goal change. id is the start date, so a later date's score uses the mode in effect on that date and changing mode never rewrites earlier scores. */
export interface BodyGoalHistoryRecord {
  id: string;
  mode: BodyGoalMode;
  /** Calorie adjustment vs maintenance, in percent (bulk +10, cut -10, recomp 0 by default). */
  percent: number;
  createdAt: string;
}
