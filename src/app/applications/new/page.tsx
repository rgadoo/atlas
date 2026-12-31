import { pageTitle } from "@/lib/title";
import { Fresh } from "@/components/fresh";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { firstParam } from "@/lib/format";
import { lower } from "@/lib/vocab";
import { Panel } from "@/components/ui";
import { FormHeader } from "@/components/form-header";
import { DetailsForm } from "../_forms/details-form";

export const generateMetadata = pageTitle((v) => `Add ${v.application.toLowerCase()}`);

export default async function NewAppPage({ searchParams }: PageProps<"/applications/new">) {
  await connection();
  await requireAdmin("/applications/new");
  const [v, areas] = await Promise.all([getVocab(), prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  return (
    <div className="max-w-[980px]">
      <FormHeader in={{ href: "/applications", label: v.applications }} title={`Add ${lower(v.application)}`} sub={`Its page opens next, where you add ${lower(v.people)} and ${lower(v.technology)}. Have a list already? Uploading a spreadsheet is quicker.`} />
      <Panel>
        <Fresh><DetailsForm v={v} areas={areas} app={null} areaId={firstParam((await searchParams).area)} back="/applications" /></Fresh>
      </Panel>
    </div>
  );
}
