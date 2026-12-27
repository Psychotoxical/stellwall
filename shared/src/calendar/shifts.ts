/** A kind of shift in a duty plan: a time span, or a whole day off or away. */
export type ShiftType = {
  code: string;
  label: string;
  /** "Früh 6–13", shown on the buttons. */
  short: string;
  start: string | null;
  end: string | null;
};

/** The shifts of the family's duty plan (first one: a nurse's early, late, night and school days). */
export const SHIFT_TYPES: ShiftType[] = [
  { code: "F1", label: "Frühdienst", short: "Früh 6–13", start: "06:00", end: "13:00" },
  { code: "F2", label: "Frühdienst", short: "Früh 6–13:30", start: "06:00", end: "13:30" },
  { code: "F3", label: "Frühdienst", short: "Früh 7–14", start: "07:00", end: "14:00" },
  { code: "S1", label: "Spätdienst", short: "Spät 13–15", start: "13:00", end: "15:00" },
  { code: "S2", label: "Spätdienst", short: "Spät 13–16", start: "13:00", end: "16:00" },
  { code: "S3", label: "Spätdienst", short: "Spät 13–20", start: "13:00", end: "20:00" },
  { code: "S4", label: "Spätdienst", short: "Spät 14–20", start: "14:00", end: "20:00" },
  { code: "S5", label: "Spätdienst", short: "Spät 14–21", start: "14:00", end: "21:00" },
  { code: "N1", label: "Nachtdienst", short: "Nacht 20:30–6:15", start: "20:30", end: "06:15" },
  { code: "hq", label: "Schule", short: "Schule", start: "08:15", end: "16:00" },
  { code: "fa", label: "Freizeitausgleich", short: "Freizeitausgleich", start: null, end: null },
  { code: "rt", label: "Regenerationstag", short: "Regenerationstag", start: null, end: null },
  { code: "u", label: "Urlaub", short: "Urlaub", start: null, end: null },
];

/** A shift at times none of the types has; it keeps its own times. */
export const OTHER_SHIFT = "dienst";

/** Codes on the printed plan that mean the same type. */
export const SHIFT_ALIASES: Record<string, string> = { sb: "hq" };

export const shiftType = (code: string) => SHIFT_TYPES.find((t) => t.code === code) ?? null;
