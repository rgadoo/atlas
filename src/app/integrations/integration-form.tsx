import { cache } from "react";
import { prisma } from "@/lib/db";
import { METHOD_LABEL, METHODS } from "@/lib/forms/catalog";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { deleteIntegrationAction, saveIntegrationAction } from "./actions";
import { EndPicker } from "./[id]/end-picker";

/** What an integration's boxes offer. Read once per page, however many forms are on it. */
export const getIntegrationChoices = cache(async () => {
  const [apps, externals, teams] = await Promise.all([
    prisma.application.findMany({ where: { archivedAt: null }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.externalSystem.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.team.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  return { apps: apps as { id: string; name: string; code?: string }[], externals, teams };
});

type End = { id: string; name: string; archivedAt: Date | null } | null;
export type Flow = {
  id: string;
  fromApplicationId: string | null;
  fromExternalId: string | null;
  toApplicationId: string | null;
  toExternalId: string | null;
  fromApplication: End;
  toApplication: End;
  method: string;
  frequency: string;
  dataTags: string[];
  description: string;
  ownerTeam: { name: string } | null;
};

const endValue = (appId: string | null | undefined, extId: string | null | undefined) => (appId ? `app:${appId}` : extId ? `ext:${extId}` : "");

/** One flow of data between two systems. Without `flow` it adds one, starting from the app ids given. */
export async function IntegrationForm({ flow, from, to, back }: { flow?: Flow | null; from?: string; to?: string; back: string }) {
  const { apps, externals, teams } = await getIntegrationChoices();
  // An archived app at one end stays pickable on its own flow.
  const gone = [flow?.fromApplication, flow?.toApplication].filter((a) => !!a?.archivedAt).map((a) => ({ id: a!.id, name: `${a!.name} (archived)` }));
  const pickable = gone.length ? [...apps, ...gone] : apps;
  const known = (id?: string) => (id && apps.some((a) => a.id === id) ? `app:${id}` : "");
  const list = `teams-${flow?.id ?? `new-${from ?? to ?? ""}`}`;
  return (
    <ActionForm action={saveIntegrationAction} submit={flow ? "Save" : "Add integration"} back={back}>
      {flow && <input type="hidden" name="id" value={flow.id} />}
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <Field label="Sends from">
          <EndPicker side="from" apps={pickable} externals={externals} initial={flow ? endValue(flow.fromApplicationId, flow.fromExternalId) : known(from)} />
        </Field>
        <Field label="Sends to">
          <EndPicker side="to" apps={pickable} externals={externals} initial={flow ? endValue(flow.toApplicationId, flow.toExternalId) : known(to)} />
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
        <Field label="How often" hint="e.g. Nightly">
          <input name="frequency" maxLength={60} defaultValue={flow?.frequency} autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Data sent" hint="separate with commas">
          <input name="dataTags" maxLength={400} defaultValue={flow?.dataTags.join(", ")} placeholder="Invoices, PII" autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Owning team" hint="pick or type">
          <input name="ownerTeam" list={list} maxLength={120} defaultValue={flow?.ownerTeam?.name ?? ""} autoComplete="off" className={INPUT} />
          <datalist id={list}>
            {teams.map((t) => (
              <option key={t.name} value={t.name} />
            ))}
          </datalist>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea name="description" rows={3} maxLength={1000} defaultValue={flow?.description} className={`${INPUT} resize-y leading-relaxed`} />
        </Field>
      </div>
    </ActionForm>
  );
}

export function RemoveIntegration({ id, back }: { id: string; back: string }) {
  return <ConfirmButton action={deleteIntegrationAction} fields={{ id, back }} label="Remove this integration" confirm="Remove this integration? You can undo it under Documents & history of either application." />;
}
