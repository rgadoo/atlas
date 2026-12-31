import { pageTitle } from "@/lib/title";
import { Fresh } from "@/components/fresh";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { getToday } from "@/lib/data";
import { prisma } from "@/lib/db";
import { firstParam } from "@/lib/format";
import { dayValue } from "@/lib/forms/common";
import { calendarDay } from "@/lib/scoring";
import { FormHeader } from "@/components/form-header";
import { appHref } from "@/lib/format";
import { Panel } from "@/components/ui";
import { DocumentForm } from "../document-form";
import { UploadFiles } from "./upload-files";

export const generateMetadata = pageTitle("Add a document");

/** Paste a note, or drop in files that already exist. */
export default async function AddDocumentPage({ searchParams }: PageProps<"/documents/new">) {
  await connection();
  const code = firstParam((await searchParams).app);
  await requireAdmin(`/documents/new${code ? `?app=${encodeURIComponent(code)}` : ""}`);
  const [apps, now] = await Promise.all([prisma.application.findMany({ where: { archivedAt: null }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } }), getToday()]);
  const today = dayValue(calendarDay(now));
  const about = apps.find((a) => a.code === code);
  const back = about ? appHref(about.code) : "/documents";
  return (
    <div>
      <FormHeader in={{ href: back, label: about?.name ?? "Documents" }} title="Add a document" sub="Everyone who can open Atlas can read these, so leave out passwords and personal details." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Paste or type">
          <Fresh><DocumentForm apps={apps} today={today} appId={about?.id} back={back} /></Fresh>
        </Panel>
        <Panel title="Or upload files">
          <Fresh><UploadFiles apps={apps} today={today} about={about?.id} back={back} /></Fresh>
        </Panel>
      </div>
    </div>
  );
}
