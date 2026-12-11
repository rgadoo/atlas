/**
 * Shared by the admin forms' save functions: reading and checking what was typed, and turning a
 * problem into a message for the form instead of an error page.
 */
import { Prisma } from "@/generated/prisma/client";

/** A problem with what was typed. Its message is shown on the form as it is. */
export class FormError extends Error {}

export type Saved<T> = { error: string } | ({ error?: undefined } & T);

/** Runs a save; a FormError (or a clash with a unique name) comes back as { error } for the form. */
export async function attempt<T extends object>(save: () => Promise<T>): Promise<Saved<T>> {
  try {
    return await save();
  } catch (e) {
    if (e instanceof FormError) return { error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "Something else already uses that name or code. Pick another." };
    throw e;
  }
}

export type Raw = Record<string, unknown>;

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const CONTROL_LINE = /[\u0000-\u001f\u007f]/;

/** A text box: trimmed; empty is "" (or an error when required); too long or odd characters are errors. */
export function text(raw: Raw, key: string, label: string, opts: { max?: number; required?: boolean; multiline?: boolean } = {}): string {
  const v = typeof raw[key] === "string" ? (raw[key] as string).trim() : "";
  const max = opts.max ?? 120;
  if (!v && opts.required) throw new FormError(`${label} can't be empty.`);
  if (v.length > max) throw new FormError(`${label} is too long (${max} characters at most).`);
  if ((opts.multiline ? CONTROL : CONTROL_LINE).test(v)) throw new FormError(`${label} has characters that can't be saved.`);
  return v;
}

/** One of a fixed list of values. */
export function choice<T extends string>(raw: Raw, key: string, label: string, allowed: readonly T[], fallback?: T): T {
  const v = typeof raw[key] === "string" ? (raw[key] as string) : "";
  if ((allowed as readonly string[]).includes(v)) return v as T;
  if (!v && fallback !== undefined) return fallback;
  throw new FormError(`Pick a ${label.toLowerCase()}.`);
}

/** A tick box: present and not "false"/"off" means ticked. */
export const ticked = (raw: Raw, key: string) => raw[key] !== undefined && raw[key] !== null && !["", "false", "off"].includes(String(raw[key]));

/** A comma-separated list: trimmed, empties and repeats dropped (ignoring case), first spelling kept. */
export function tags(raw: Raw, key: string, label: string, max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of text(raw, key, label, { max: 400 }).split(",")) {
    const s = t.trim();
    if (!s || seen.has(s.toLowerCase())) continue;
    if (s.length > 40) throw new FormError(`Each ${label.toLowerCase()} entry is 40 characters at most.`);
    seen.add(s.toLowerCase());
    out.push(s);
  }
  if (out.length > max) throw new FormError(`${label}: ${max} at most.`);
  return out;
}

/** A date box (yyyy-mm-dd), stored as that calendar day at midnight UTC. Empty is null. */
export function day(raw: Raw, key: string, label: string): Date | null {
  const v = text(raw, key, label, { max: 10 });
  if (!v) return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)) : null;
  if (!d || d.getUTCMonth() !== +m![2]! - 1 || d.getUTCDate() !== +m![3]! || d.getUTCFullYear() < 1990 || d.getUTCFullYear() > 2100) throw new FormError(`${label} isn't a real date.`);
  return d;
}

/** The yyyy-mm-dd a date box shows. */
export const dayValue = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

/** A database id from a form; anything else is null. */
export const uuid = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null);

/** A form's fields as a plain object (the last value wins when a name repeats). */
export const formObject = (fd: FormData): Raw => Object.fromEntries(fd.entries());
