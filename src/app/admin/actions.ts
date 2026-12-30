"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, adminKey, clientId, isHttps, unlockLimiter } from "@/lib/admin";
import { keyMatches, makeToken, safeNext, SESSION_HOURS } from "@/lib/admin-token";

export type UnlockState = { error: string | null };

/** Checks the typed key and, if it matches, unlocks the admin area in this browser. */
export async function unlock(_: UnlockState, formData: FormData): Promise<UnlockState> {
  const key = adminKey();
  if (!key) return { error: "Editing isn’t set up: no key is set." };
  const typed = String(formData.get("key") ?? "");
  if (!typed.trim()) return { error: "Enter the editing key." };

  const client = await clientId();
  const now = Date.now();
  const wait = unlockLimiter.blockedFor(client, now);
  if (wait > 0) return { error: `Too many wrong keys. Try again in ${Math.ceil(wait / 60_000)} min.` };
  if (typed.length > 500 || !keyMatches(typed, key)) {
    unlockLimiter.fail(client, now);
    return { error: "That key doesn't match." };
  }
  unlockLimiter.clear(client);

  (await cookies()).set(ADMIN_COOKIE, makeToken(key, now), {
    httpOnly: true,
    sameSite: "strict",
    secure: await isHttps(),
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  // Edit buttons appear on every page now, so drop pages the browser kept from before.
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")));
}

/** Locks the admin area again in this browser. */
export async function lock(formData: FormData): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")));
}
