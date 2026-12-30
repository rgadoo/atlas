"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { screenChange } from "@/lib/changes";

const Input = z.object({
  id: z.uuid(),
  status: z.enum(["linked", "rejected"]),
});

/**
 * Confirm or reject a suggested link between an app and a repo, job or security profile.
 * Bad input is ignored, and only links still waiting for review change: a stale form
 * submitted twice, or after someone else decided, does nothing.
 */
export async function setLinkStatus(formData: FormData): Promise<void> {
  await requireAdmin("/data/links");
  const parsed = Input.safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return;
  const link = await prisma.sourceLink.findUnique({ where: { id: parsed.data.id }, select: { applicationId: true } });
  if (!link) return;
  const { result: count } = await screenChange(prisma, [link.applicationId], async (tx) => {
    const { count } = await tx.sourceLink.updateMany({
      where: { id: parsed.data.id, status: "suggested" },
      data: { status: parsed.data.status },
    });
    return count;
  });
  // A confirmed link changes that app's signals and score everywhere, not just on this page.
  if (count > 0) revalidatePath("/", "layout");
}
