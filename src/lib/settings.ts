/** The team's time zone (IANA name, e.g. America/Chicago) from ATLAS_TIMEZONE; UTC if unset or invalid. */
function timeZone(): string {
  const tz = process.env.ATLAS_TIMEZONE?.trim();
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    console.warn(`ATLAS_TIMEZONE "${tz}" is not a valid time zone; using UTC.`);
    return "UTC";
  }
}

/**
 * Every threshold the scoring rules use, in one place.
 * Change a number here and every screen follows.
 */
export const SETTINGS = {
  /** "Today" for support dates and day counts means the calendar date in this zone. */
  timeZone: timeZone(),
  /** A technology that loses support within this many months is a "support cliff". */
  cliffMonths: 12,
  /** Commits in 90 days that count as fully active (Activity factor = 100). */
  activeCommitBenchmark: 120,
  /** Last commit within this many days → Active; within slowDays → Slow; older → Dormant. */
  activeDays: 30,
  slowDays: 180,
  /** A lead developer on more than this many apps lowers Staffing. */
  leadOverloadApps: 5,
  /** Score bands. */
  bands: { good: 70, watch: 50 },
  /** Minimum number of factors with data before an app gets a score. */
  minFactors: 3,
} as const;

export type Settings = typeof SETTINGS;
