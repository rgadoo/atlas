import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { firstParam, fullDate } from "@/lib/format";
import { dayValue, uuid } from "@/lib/forms/common";
import { TECH_CATEGORIES, TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AddedNote, AdminHeader } from "../../admin-ui";
import { deleteTechnologyAction, saveTechnologyAction } from "../actions";

const SOURCE = { endoflife: "endoflife.date", vendor: "the vendor", manual: "typed in here" } as const;

/** Admin → Technology → one technology (or "new"): its name, category and support dates. */
export default async function AdminTechnologyPage({ params, searchParams }: PageProps<"/admin/technology/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/technology/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const sp = await searchParams;
  const [v, tech] = await Promise.all([
    getVocab(),
    id ? prisma.technology.findUnique({ where: { id }, include: { usedBy: { include: { application: { select: { id: true, code: true, name: true, archivedAt: true } } } } } }) : null,
  ]);
  if (!isNew && !tech) notFound();

  return (
    <div className="max-w-[880px]">
      <AdminHeader title={tech ? tech.name : "Add technology"} back={{ href: "/admin/technology", label: v.technology }} />
      <AddedNote show={firstParam(sp.added) === "1"}>Added {tech?.name}. Add it to an app from the app&apos;s form.</AddedNote>
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <ActionForm action={saveTechnologyAction} submit={tech ? "Save" : "Add technology"} saved="Saved. The runway and warnings use the new dates.">
            {tech && <input type="hidden" name="id" value={tech.id} />}
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Field label="Name" hint="one per version, e.g. .NET 8">
                <input name="name" required maxLength={120} defaultValue={tech?.name} placeholder="SQL Server 2019" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Category">
                <select name="category" required defaultValue={tech?.category ?? ""} className={INPUT}>
                  <option value="" disabled>
                    Pick one…
                  </option>
                  {TECH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {TECH_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Product" hint="blank: worked out from the name">
                <input name="family" maxLength={120} defaultValue={tech?.family} placeholder="SQL Server" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Version" hint="blank: worked out from the name">
                <input name="version" maxLength={40} defaultValue={tech?.version ?? ""} placeholder="2019" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Vendor">
                <input name="vendor" maxLength={120} defaultValue={tech?.vendor ?? ""} placeholder="Microsoft" autoComplete="off" className={INPUT} />
              </Field>
              <div className="flex items-end pb-2">
                <Check name="isLts" label="Long-term support release" defaultChecked={tech?.isLts} />
              </div>
              <Field label="End of support" hint="regular fixes stop">
                <input name="supportEnd" type="date" defaultValue={dayValue(tech?.supportEnd)} className={INPUT} />
              </Field>
              <Field label="End of security fixes" hint="if later than support">
                <input name="securityEnd" type="date" defaultValue={dayValue(tech?.securityEnd)} className={INPUT} />
              </Field>
              <Field label="Support note" hint="when there are no dates, e.g. “Supported while the vendor contract lasts”" className="col-span-2">
                <input name="supportNote" maxLength={500} defaultValue={tech?.supportNote ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Other names" hint="how spreadsheets may write it, separated by commas" className="col-span-2">
                <input name="aliases" maxLength={400} defaultValue={tech?.aliases.join(", ")} placeholder="MSSQL 2019, SQL 2019" autoComplete="off" className={INPUT} />
              </Field>
            </div>
            {tech?.datesCheckedOn && (
              <p className="mt-3 text-[12.5px] text-faint">
                Dates last checked {fullDate(tech.datesCheckedOn)}, {SOURCE[tech.datesSource]}.
              </p>
            )}
          </ActionForm>
        </Panel>
        {tech && (
          <Panel title="Used by" sub="Change an app's stack from that app's form.">
            {tech.usedBy.length ? (
              <ul className="flex flex-col gap-2 text-[13.5px]">
                {tech.usedBy.map((u) => (
                  <li key={u.id} className="flex items-center gap-3">
                    <span className="font-mono text-[12.5px] text-code-ink">{u.application.code}</span>
                    <Link href={`/admin/applications/${u.application.id}`} className="link">
                      {u.application.name}
                    </Link>
                    <span className="text-mute">
                      {u.status === "target" ? "moving to it" : "runs on it"}
                      {u.application.archivedAt ? " · archived" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <p className="text-[13.5px] text-mute">No app uses it.</p>
                <div className="mt-4">
                  <ConfirmButton action={deleteTechnologyAction} fields={{ id: tech.id }} label="Remove this technology" confirm={`Remove ${tech.name} from Atlas? This can't be undone.`} />
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
