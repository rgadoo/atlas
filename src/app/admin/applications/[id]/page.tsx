import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { appHref } from "@/lib/format";
import { uuid } from "@/lib/forms/common";

/** The address an app's form had in earlier versions: opens the app's own page to edit. */
export default async function OldAppFormPage({ params }: PageProps<"/admin/applications/[id]">) {
  await connection();
  const id = uuid((await params).id);
  const app = id ? await prisma.application.findUnique({ where: { id }, select: { code: true, archivedAt: true } }) : null;
  if (!app) notFound();
  redirect(app.archivedAt ? "/applications" : `${appHref(app.code)}?edit=details`);
}
