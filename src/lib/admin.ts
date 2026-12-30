/**
 * Who may change data: anyone who unlocked the admin area with ATLAS_ADMIN_KEY in this browser.
 * Every server action that writes calls isAdmin() itself; hiding a button is only a convenience.
 */
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AttemptLimiter, keyStatus, tokenValid, type KeyStatus } from "@/lib/admin-token";

export const ADMIN_COOKIE = "atlas_admin";

/** True when a proxy passes other computers' requests on to Atlas. */
export const behindProxy = () => process.env.ATLAS_TRUST_PROXY === "true";

export function adminKeyStatus(): KeyStatus {
  return keyStatus(process.env.ATLAS_ADMIN_KEY, behindProxy());
}

/** The configured key, or null while the admin area is off (no key, or too short). */
export function adminKey(): string | null {
  return adminKeyStatus() === "ok" ? process.env.ATLAS_ADMIN_KEY!.trim() : null;
}

/** True when this request comes from a browser that unlocked the admin area. Reads the request's cookies. */
export async function isAdmin(): Promise<boolean> {
  // The cookie is checked against the time now, so this never belongs in a page prepared ahead of a visit.
  await connection();
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  const key = adminKey();
  return key !== null && tokenValid(token, key, Date.now());
}

/** For actions and pages that only an admin may use: sends anyone else to unlock first, then back. */
export async function requireAdmin(next: string): Promise<void> {
  if (!(await isAdmin())) redirect(`/admin?next=${encodeURIComponent(next)}`);
}

/** Wrong-key attempts for the unlock form, shared by every request this server handles. */
export const unlockLimiter = new AttemptLimiter();

/**
 * A name for the client, for counting wrong keys. Any client can write X-Forwarded-For, so it is only
 * believed when ATLAS_TRUST_PROXY=true says a proxy in front of Atlas sets it. Otherwise every request
 * counts as one client: on one machine that is the truth, and a header can't buy extra guesses.
 */
export async function clientId(): Promise<string> {
  if (!behindProxy()) return "local";
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 64) || "local";
}

/** Cookies marked Secure only travel over https, so mark them only when Atlas is served that way. */
export async function isHttps(): Promise<boolean> {
  return (await headers()).get("x-forwarded-proto") === "https";
}
