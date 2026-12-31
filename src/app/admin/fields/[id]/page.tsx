import { pageTitle } from "@/lib/title";
import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { safePath } from "@/lib/admin-token";
import { firstParam } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { factKey } from "@/lib/facts/fields";
import { DEFAULT_COLUMNS, toQuery } from "@/lib/facts/query";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AdminHeader } from "../../admin-ui";
import { archiveFieldAction, combineAnswersAction } from "../actions";
import { FieldForm } from "../field-form";

export const generateMetadata = pageTitle("A fact to keep");

/** Settings → Fields → one field (or "new"). */
export default async function AdminFieldPage({ params, searchParams }: PageProps<"/admin/fields/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/fields/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  const field = id ? await prisma.customField.findUnique({ where: { id }, include: { _count: { select: { values: true } } } }) : null;
  if (!isNew && !field) notFound();
  const [headings, counts] = await Promise.all([
    prisma.customField.findMany({ distinct: ["groupName"], select: { groupName: true }, orderBy: { groupName: "asc" } }),
    field ? prisma.fieldValue.groupBy({ by: ["value"], where: { fieldId: field.id }, _count: { _all: true } }) : [],
  ]);
  const n = (o: string) => counts.find((c) => c.value === o)?._count._all ?? 0;
  const back = safePath(firstParam((await searchParams).back)) ?? "/admin/fields";
  return (
    <div className="max-w-[980px]">
      <AdminHeader
        title={field ? field.label : "Add a field"}
        back={{ href: "/admin/fields", label: "Fields" }}
        right={
          field && !field.archivedAt && (
            <>
            <Link className="btn btn-pri whitespace-nowrap" href={`/data/type?field=${encodeURIComponent(factKey(field.key))}`}>
              Fill in the answers
            </Link>
            <Link className="btn whitespace-nowrap" href={`/find?${toQuery({ q: "", filters: [], columns: [factKey(field.key), ...DEFAULT_COLUMNS], group: field.type === "choice" || field.type === "yes_no" ? factKey(field.key) : null, sort: null, desc: false })}`}>
              See them in a report
            </Link>
            </>
          )
        }
      />
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <Fresh><FieldForm field={field && { id: field.id, label: field.label, help: field.help, groupName: field.groupName, type: field.type, options: field.options, answered: field._count.values }} headings={headings.map((h) => h.groupName)} back={back} /></Fresh>
        </Panel>
        {field?.type === "choice" && field.options.length > 0 && (
          <Panel title="Rename or combine answers" sub="For the same answer spelled two ways. Every app and saved question follows.">
            <ActionForm key={field.options.join("|")} action={combineAnswersAction} submit="Change on every app" submitClass="btn">
              <input type="hidden" name="id" value={field.id} />
              <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                <Field label="Change this answer">
                  <select name="from" className={INPUT}>
                    {field.options.map((o) => <option key={o} value={o}>{o} ({n(o)})</option>)}
                  </select>
                </Field>
                <Field label="To" hint="pick one, or type a new name">
                  <input name="to" list="answers" required maxLength={80} autoComplete="off" className={INPUT} />
                  <datalist id="answers">{field.options.map((o) => <option key={o} value={o} />)}</datalist>
                </Field>
              </div>
            </ActionForm>
          </Panel>
        )}
        {field && (
          <Panel title={field.archivedAt ? "Bring it back" : "Archive"}>
            <p className="mb-3 text-[14px] text-mute">{field.archivedAt ? "This field is hidden. Its answers were kept." : "Hides it from every page and list. Its answers are kept, and you can bring it back."}</p>
            <ConfirmButton action={archiveFieldAction} fields={{ id: field.id, archive: field.archivedAt ? "no" : "yes" }} label={field.archivedAt ? "Bring back this field" : "Archive this field"} />
          </Panel>
        )}
      </div>
    </div>
  );
}
