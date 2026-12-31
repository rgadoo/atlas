/** Plain row data and labels shared by server pages and client views (no server imports here). */

export type SupportBand = "ended" | "soon" | "ok" | "unknown";

export const SUPPORT_BAND: Record<SupportBand, { label: string; color: string; chip: string }> = {
  ended: { label: "Outdated software", color: "var(--color-critical)", chip: "chip chip-risk" },
  soon: { label: "Outdated within a year", color: "var(--color-watch)", chip: "chip chip-warn" },
  ok: { label: "Supported", color: "var(--color-good)", chip: "chip chip-ok" },
  unknown: { label: "Not confirmed", color: "var(--color-na)", chip: "chip border-dashed text-mute" },
};

/** For sorting: outdated first. */
export const SUPPORT_ORDER: Record<SupportBand, number> = { ended: 0, soon: 1, unknown: 2, ok: 3 };

/** One app as a row of the list views (plain data, so client components can use it too). */
export interface AppRow {
  code: string;
  name: string;
  area: { code: string; name: string; color: string };
  tier: number | null;
  lifecycle: string;
  manager: string | null;
  owner: string | null;
  /** Who fixes it day to day. */
  supporter: string | null;
  stack: string;
  support: SupportBand;
  supportDetail: string | null;
  score: number | null;
  band: "good" | "watch" | "critical" | "not_assessed";
  developers: number;
  repo: boolean;
}

/** Outdated software first, then the most critical, then by name. */
export const byAttention = (a: AppRow, b: AppRow) =>
  SUPPORT_ORDER[a.support] - SUPPORT_ORDER[b.support] || (a.tier ?? 9) - (b.tier ?? 9) || a.name.localeCompare(b.name);
