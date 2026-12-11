/**
 * The admin key and the admin session cookie, as plain functions (no Next.js imports, so tests can run them).
 *
 * There are no user accounts: whoever has the key from ATLAS_ADMIN_KEY can unlock the admin area.
 * Unlocking sets a cookie holding an expiry time and an HMAC of it made with the key itself, so
 * nothing is stored on the server, and changing the key locks every browser out at once.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Shorter keys are refused. A short key is fine on one machine, where wrong guesses are capped
 * (see AttemptLimiter); use a long one if Atlas is ever reachable from other machines.
 */
export const MIN_KEY_LENGTH = 4;
/** How long an unlock lasts before the key is asked for again. */
export const SESSION_HOURS = 12;
const SESSION_MS = SESSION_HOURS * 3_600_000;

export type KeyStatus = "ok" | "missing" | "short";

export function keyStatus(key: string | undefined): KeyStatus {
  const k = key?.trim() ?? "";
  if (!k) return "missing";
  return k.length < MIN_KEY_LENGTH ? "short" : "ok";
}

/** True when the typed key is the configured one. Fixed-length digests, compared in constant time. */
export function keyMatches(typed: string, key: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
  return timingSafeEqual(digest(typed.trim()), digest(key.trim()));
}

const sign = (key: string, expires: number) => createHmac("sha256", key.trim()).update(`atlas-admin:${expires}`).digest("base64url");

/** The cookie value for a session starting now: "<expiry ms>.<signature>". */
export function makeToken(key: string, now: number): string {
  const expires = now + SESSION_MS;
  return `${expires}.${sign(key, expires)}`;
}

/** True for a cookie this key signed that has not expired. */
export function tokenValid(token: string | undefined, key: string, now: number): boolean {
  const m = /^(\d{13,16})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!m) return false;
  const expires = Number(m[1]);
  // Expired, or further ahead than any session this code issues.
  if (expires <= now || expires > now + SESSION_MS + 60_000) return false;
  const want = Buffer.from(sign(key, expires));
  const got = Buffer.from(m[2]!);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * Wrong-key attempts, counted per client and in total, so the key can't be guessed by trying many.
 * In memory: a restart clears it, which is fine for a tool on one machine.
 */
export class AttemptLimiter {
  private fails = new Map<string, number[]>();
  private all: number[] = [];

  constructor(
    private readonly perClient = 10,
    private readonly overall = 50,
    private readonly windowMs = 15 * 60_000,
  ) {}

  /** Milliseconds until this client may try again; 0 when it may try now. */
  blockedFor(client: string, now: number): number {
    const recent = (list: number[]) => list.filter((t) => t > now - this.windowMs);
    this.all = recent(this.all);
    const mine = recent(this.fails.get(client) ?? []);
    const wait = (list: number[], max: number) => (list.length >= max ? list[list.length - max]! + this.windowMs - now : 0);
    return Math.max(wait(mine, this.perClient), wait(this.all, this.overall));
  }

  fail(client: string, now: number) {
    const mine = (this.fails.get(client) ?? []).filter((t) => t > now - this.windowMs);
    mine.push(now);
    this.fails.set(client, mine);
    this.all.push(now);
    // Keep the map small if many clients fail once and never return.
    if (this.fails.size > 1000) for (const [k, v] of this.fails) if (!v.some((t) => t > now - this.windowMs)) this.fails.delete(k);
  }

  clear(client: string) {
    this.fails.delete(client);
  }
}

/** Where to go after unlocking: only a path inside Atlas, never another site. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?![/\\])[\x21-\x7e]{0,200}$/.test(next) ? next : "/admin";
}
