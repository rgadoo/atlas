"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { applyLinks, type LinkValues } from "@/lib/links";

/** After a failed save, `values` holds what was typed so the form can show it again. */
export type LinksState = { error: string | null; saved: boolean; values?: LinkValues };

/** The "Edit links" form: repository, build pipeline and security scan for one app. */
export async function saveLinks(_: LinksState, formData: FormData): Promise<LinksState> {
  const get = (n: string) => String(formData.get(n) ?? "").slice(0, 500);
  const values: LinkValues = { repository: get("repository"), pipeline: get("pipeline"), security: get("security") };
  if (!(await isAdmin())) return { error: "Editing was turned off. Turn it on again to change links.", saved: false, values };
  const result = await applyLinks(prisma, get("appId"), values);
  if ("error" in result) return { error: result.error, saved: false, values };
  // A link changes this app's signals, score and Health tab everywhere.
  if (result.changes.length) revalidatePath("/", "layout");
  return { error: null, saved: true };
}
