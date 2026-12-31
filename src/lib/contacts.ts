/**
 * Who to contact about an app. Four roles have a main person and a backup; the main one is marked, and anyone
 * else in the role is a backup. Every screen, report and file works this out here, so they name the same people.
 */
export const CONTACT_ROLES = ["business_owner", "dev_manager", "support", "custodian"] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];
export const isContactRole = (role: string): role is ContactRole => (CONTACT_ROLES as readonly string[]).includes(role);

/** What each role is for, in one line. */
export const ROLE_MEANS: Record<string, string> = {
  business_owner: "Decides what it should do. Ask here for changes",
  dev_manager: "Answers for how it is built",
  support: "Fixes it day to day",
  custodian: "Looks after the system and its data",
  principal_architect: "Decides how it fits together",
  developer: "Writes the code",
  dba: "Runs the database",
  analyst: "Works out what is needed",
};

export interface Contactable {
  role: string;
  name: string;
  isPrimary: boolean;
  /** An open position rather than a person. */
  open: boolean;
  personId: string | null;
  /** They have left or moved on. */
  left?: boolean;
}

/** The main person in a role and everyone behind them. With nobody marked, the first real person counts as the main one. */
export function pair<T extends Contactable>(people: readonly T[], role: string): { main: T | null; backups: T[] } {
  const on = people.filter((p) => p.role === role);
  const main = on.find((p) => p.isPrimary) ?? on.find((p) => !p.open) ?? on[0] ?? null;
  return { main, backups: on.filter((p) => p !== main) };
}

/** Everyone to try when something is wrong, in order: support, then the technology side, then the owner. */
export function callOrder<T extends Contactable>(people: readonly T[]): T[] {
  const everyone = (role: string) => {
    const { main, backups } = pair(people, role);
    return [...(main ? [main] : []), ...backups];
  };
  const lead = people.filter((p) => p.role === "developer" && p.isPrimary);
  const seen = new Set<string>();
  return [...everyone("support"), ...everyone("dev_manager"), ...lead, ...everyone("business_owner")].filter((p) => !p.open && !p.left && !!p.personId && !seen.has(p.personId) && !!seen.add(p.personId));
}

/** Who stands in for the person to call first, in the same role. Null when nobody can be called at all. */
export function standIn<T extends Contactable>(people: readonly T[]): { first: T; backups: T[] } | null {
  const first = callOrder(people)[0];
  if (!first) return null;
  return { first, backups: people.filter((p) => p.role === first.role && p.role !== "developer" && !p.open && !p.left && p.personId !== first.personId) };
}

/** The contact roles that hang on one person: somebody has the role and nobody is there to stand in. */
export const uncovered = (people: readonly Contactable[]): ContactRole[] =>
  CONTACT_ROLES.filter((role) => {
    const { main, backups } = pair(people, role);
    return !!main && !main.open && !backups.some((p) => !p.open && !p.left && p.personId !== main.personId);
  });

/** How important an app is, in words. */
export const tierText = (tier: number | null | undefined): string => (!tier ? "Importance not set" : tier === 1 ? "Most critical" : `Importance ${tier} of 5`);

/** A phone number as a link the phone understands; an extension is dialled after a pause. */
export const telHref = (phone: string): string => {
  const [main, ext] = phone.split(/\s*(?:ext\.?|x)\s*(?=\d)/i);
  return `tel:${main!.replace(/[^\d+]/g, "")}${ext ? `,${ext.replace(/\D/g, "")}` : ""}`;
};
