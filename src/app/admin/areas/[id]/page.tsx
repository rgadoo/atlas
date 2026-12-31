import { pageTitle } from "@/lib/title";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { safePath } from "@/lib/admin-token";
import { firstParam, plural } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { lower } from "@/lib/vocab";
import { Fresh } from "@/components/fresh";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AdminHeader } from "../../admin-ui";
import { deleteAreaAction, saveAreaAction } from "../actions";

export const generateMetadata = pageTitle((v) => v.businessArea);

/** Settings → Business areas → one area (or "new"). */
export default async function AdminAreaPage({ params, searchParams }: PageProps<"/admin/areas/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/areas/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const [v, area] = await Promise.all([getVocab(), id ? prisma.businessArea.findUnique({ where: { id }, include: { _count: { select: { applications: true } } } }) : null]);
  if (!isNew && !area) notFound();

  const back = safePath(firstParam((await searchParams).back)) ?? "/admin/areas";
  return (
    <div className="max-w-[980px]">
      <AdminHeader title={area ? area.name : `Add ${lower(v.businessArea)}`} back={{ href: "/admin/areas", label: v.businessAreas }} />
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <Fresh><ActionForm action={saveAreaAction} submit={area ? "Save" : `Add ${lower(v.businessArea)}`} back={back}>
            {area && <input type="hidden" name="id" value={area.id} />}
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 gap-y-4">
              <Field label="Name">
                <input name="name" required maxLength={60} defaultValue={area?.name} placeholder="Finance" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Code" hint="short, used in links and imports">
                <input name="code" required maxLength={12} defaultValue={area?.code} placeholder="FIN" autoComplete="off" className={`${INPUT} font-mono uppercase placeholder:normal-case`} />
              </Field>
              <Field label="Color" hint="the dot beside its name">
                <input name="color" type="color" defaultValue={area?.color ?? "#8b93a1"} className="h-[38px] w-24 cursor-pointer rounded-[9px] border border-line-2 bg-well p-1" />
              </Field>
              <Field label="Order" hint="lower comes first; blank puts a new one last">
                <input name="sortOrder" type="number" min={0} max={999} defaultValue={area?.sortOrder} className={`${INPUT} max-w-[120px]`} />
              </Field>
            </div>
          </ActionForm></Fresh>
        </Panel>
        {area && (
          <Panel title="Remove">
            {area._count.applications ? (
              <p className="text-[13.5px] text-mute">
                {plural(area._count.applications, lower(v.application), lower(v.applications))} (archived ones included) belong here. Move them to another {lower(v.businessArea)} before removing it.
              </p>
            ) : (
              <ConfirmButton action={deleteAreaAction} fields={{ id: area.id }} label={`Remove this ${lower(v.businessArea)}`} confirm={`Remove ${area.name}? This can't be undone.`} />
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
