import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { firstParam } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { METHOD_LABEL, METHODS } from "@/lib/forms/catalog";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AdminHeader } from "../../admin-ui";
import { deleteIntegrationAction, saveIntegrationAction } from "../actions";
import { EndPicker } from "./end-picker";

/** Admin → Integrations → one flow (or "new", optionally starting from ?app=<id>). */
export default async function AdminIntegrationPage({ params, searchParams }: PageProps<"/admin/integrations/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/integrations/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const startApp = uuid(firstParam((await searchParams).app));

  const [v, apps, externals, teams, flow] = await Promise.all([
    getVocab(),
    prisma.application.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.externalSystem.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.team.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    id ? prisma.integration.findUnique({ where: { id }, include: { ownerTeam: true, fromApplication: true, toApplication: true } }) : null,
  ]);
  if (!isNew && !flow) notFound();

  // An archived app at one end stays pickable on its own flow.
  const withArchived = [...apps];
  for (const a of [flow?.fromApplication, flow?.toApplication]) if (a?.archivedAt && !withArchived.some((x) => x.id === a.id)) withArchived.push({ id: a.id, name: `${a.name} (archived)` });
  const endValue = (appId: string | null | undefined, extId: string | null | undefined) => (appId ? `app:${appId}` : extId ? `ext:${extId}` : "");
  const from = flow ? endValue(flow.fromApplicationId, flow.fromExternalId) : startApp && apps.some((a) => a.id === startApp) ? `app:${startApp}` : "";
  const back = startApp ? `/admin/integrations?app=${startApp}` : "/admin/integrations";

  return (
    <div className="max-w-[880px]">
      <AdminHeader title={flow ? "Integration" : "Add integration"} back={{ href: back, label: v.integrations }} />
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <ActionForm action={saveIntegrationAction} submit={flow ? "Save" : "Add integration"} saved="Saved.">
            {flow && <input type="hidden" name="id" value={flow.id} />}
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Field label="Sends from">
                <EndPicker side="from" apps={withArchived} externals={externals} initial={from} />
              </Field>
              <Field label="Sends to">
                <EndPicker side="to" apps={withArchived} externals={externals} initial={flow ? endValue(flow.toApplicationId, flow.toExternalId) : ""} />
              </Field>
              <Field label="How">
                <select name="method" required defaultValue={flow?.method ?? ""} className={INPUT}>
                  <option value="" disabled>
                    Pick one…
                  </option>
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABEL[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="How often" hint="e.g. Nightly, Real-time">
                <input name="frequency" maxLength={60} defaultValue={flow?.frequency} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Data sent" hint="separate with commas">
                <input name="dataTags" maxLength={400} defaultValue={flow?.dataTags.join(", ")} placeholder="Invoices, PII" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Owning team" hint="pick or type a new one">
                <input name="ownerTeam" list="teams" maxLength={120} defaultValue={flow?.ownerTeam?.name ?? ""} autoComplete="off" className={INPUT} />
                <datalist id="teams">
                  {teams.map((t) => (
                    <option key={t.name} value={t.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Description" className="col-span-2">
                <textarea name="description" rows={3} maxLength={1000} defaultValue={flow?.description} className={`${INPUT} resize-y leading-relaxed`} />
              </Field>
            </div>
          </ActionForm>
        </Panel>
        {flow && (
          <Panel title="Remove">
            <ConfirmButton action={deleteIntegrationAction} fields={{ id: flow.id }} label="Remove this integration" confirm="Remove this integration? This can't be undone." />
          </Panel>
        )}
      </div>
    </div>
  );
}
