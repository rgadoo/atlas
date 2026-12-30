import Link from "next/link";
import { detailsStamp, LIFECYCLE_LABEL, LIFECYCLES, SOURCING_LABEL, SOURCINGS, TIERS } from "@/lib/forms/apps";
import { lower, type Vocab } from "@/lib/vocab";
import { ActionForm } from "@/components/form-kit";
import { OpenedWith } from "@/components/fresh";
import { Field, INPUT } from "@/components/fields";
import { saveAppAction } from "./actions";

const TIER_HINT: Record<number, string> = { 1: " · critical", 5: " · lowest" };

type AppRow = { id: string; code: string; name: string; description: string; areaId: string; tier: number | null; lifecycle: string; sourcing: string; dataTags: string[] };

/** An app's own details: its name, area, tier and so on. Without `app` it adds one. */
export function DetailsForm({ v, areas, app, areaId, back }: { v: Vocab; areas: { id: string; name: string }[]; app: AppRow | null; areaId?: string; back: string }) {
  if (!areas.length)
    return (
      <p className="text-[14px] text-mute">
        Add a {lower(v.businessArea)} first: every {lower(v.application)} belongs to one.{" "}
        <Link href={`/admin/areas/new?back=${encodeURIComponent("/applications/new")}`} className="link">
          Add a {lower(v.businessArea)}
        </Link>
      </p>
    );
  return (
    <ActionForm action={saveAppAction} submit={app ? "Save" : `Add ${lower(v.application)}`} back={back}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        {app && <input type="hidden" name="id" value={app.id} />}
        {app && <OpenedWith value={detailsStamp(app)} />}
        <Field label="Name">
          <input name="name" required maxLength={120} defaultValue={app?.name} placeholder="Expense Desk" autoComplete="off" className={INPUT} />
        </Field>
        <Field label="Code" hint="short and unique, e.g. EXD">
          <input name="code" required maxLength={16} defaultValue={app?.code} placeholder="EXD" autoComplete="off" className={`${INPUT} font-mono uppercase placeholder:normal-case`} />
        </Field>
        <Field label={v.businessArea}>
          <select name="areaId" required defaultValue={app?.areaId ?? (areas.some((a) => a.id === areaId) ? areaId : "")} className={INPUT}>
            <option value="" disabled>
              Pick one…
            </option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tier" hint="1 is the most critical">
          <select name="tier" defaultValue={app?.tier ?? ""} className={INPUT}>
            <option value="">Not set</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                Tier {t}
                {TIER_HINT[t] ?? ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Lifecycle">
          <select name="lifecycle" defaultValue={app?.lifecycle ?? "active"} className={INPUT}>
            {LIFECYCLES.map((l) => (
              <option key={l} value={l}>
                {LIFECYCLE_LABEL[l]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Built by">
          <select name="sourcing" defaultValue={app?.sourcing ?? "in_house"} className={INPUT}>
            {SOURCINGS.map((s) => (
              <option key={s} value={s}>
                {SOURCING_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea name="description" rows={3} maxLength={2000} defaultValue={app?.description} placeholder="What it does and who uses it" className={`${INPUT} resize-y leading-relaxed`} />
        </Field>
        <Field label="Data it holds" hint="separate with commas, e.g. PII, Financial" className="sm:col-span-2">
          <input name="dataTags" maxLength={400} defaultValue={app?.dataTags.join(", ")} autoComplete="off" className={INPUT} />
        </Field>
      </div>
    </ActionForm>
  );
}
