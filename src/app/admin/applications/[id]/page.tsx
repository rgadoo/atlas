import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { appHref, firstParam } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { LIFECYCLE_LABEL, LIFECYCLES, ROLES, SOURCING_LABEL, SOURCINGS, TIERS } from "@/lib/forms/apps";
import { TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { lower, roleLabel, type Vocab } from "@/lib/vocab";
import { ActionForm } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AddedNote, AdminHeader } from "../../admin-ui";
import { saveAppAction } from "../actions";
import { RolesEditor } from "./roles-editor";
import { StackEditor } from "./stack-editor";

const TIER_HINT: Record<number, string> = { 1: " · critical", 5: " · lowest" };

/** Admin → Applications → one app: its details, its people and its stack, each saved on its own. "new" adds one. */
export default async function AdminAppPage({ params, searchParams }: PageProps<"/admin/applications/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/applications/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const sp = await searchParams;

  const [v, areas, app] = await Promise.all([
    getVocab(),
    prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    id
      ? prisma.application.findUnique({
          where: { id },
          include: { assignments: { include: { person: true, position: true } }, stack: { include: { technology: true } } },
        })
      : null,
  ]);
  if (!isNew && !app) notFound();

  const details = (
    <Panel title="Details">
      {areas.length ? (
        <ActionForm action={saveAppAction} submit={isNew ? `Add ${lower(v.application)}` : "Save details"} saved="Saved. Every page shows the change.">
          <DetailsFields v={v} areas={areas} app={app} areaId={firstParam(sp.area)} />
        </ActionForm>
      ) : (
        <p className="text-[13.5px] text-mute">
          Add a {lower(v.businessArea)} first: every {lower(v.application)} belongs to one.{" "}
          <Link href="/admin/areas/new" className="link">
            Add a {lower(v.businessArea)}
          </Link>
        </p>
      )}
    </Panel>
  );

  if (!app)
    return (
      <div className="max-w-[880px]">
        <AdminHeader title={`Add ${lower(v.application)}`} sub={`${v.people} and ${lower(v.technology)} can be added once it's saved.`} back={{ href: "/admin/applications", label: v.applications }} />
        {details}
      </div>
    );

  const [people, positions, techs] = await Promise.all([
    prisma.person.findMany({
      where: { OR: [{ isActive: true }, { assignments: { some: { applicationId: app.id } } }] },
      select: { id: true, fullName: true, jobTitle: true, isActive: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.position.findMany({ where: { status: "open" }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    prisma.technology.findMany({ select: { id: true, name: true, category: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
  ]);
  const roleEntries = app.assignments
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || (a.person?.fullName ?? a.position?.title ?? "").localeCompare(b.person?.fullName ?? b.position?.title ?? ""))
    .map((a) => ({ role: a.role, personId: a.personId, positionId: a.positionId, isPrimary: a.isPrimary }));

  return (
    <div className="max-w-[880px]">
      <AdminHeader
        title={app.name}
        sub={
          <>
            <span className="font-mono text-code-ink">{app.code}</span>
            {app.archivedAt ? " · archived" : " · changes show everywhere as soon as they're saved, and in its Field history"}
          </>
        }
        back={{ href: "/admin/applications", label: v.applications }}
        right={
          !app.archivedAt && (
            <Link href={appHref(app.code)} className="btn whitespace-nowrap">
              Open its page
            </Link>
          )
        }
      />
      <AddedNote show={firstParam(sp.added) === "1"}>
        Added {app.name}. Now add its {lower(v.people)} and {lower(v.technology)} below.
      </AddedNote>
      <div className="flex flex-col gap-5">
        {details}
        <Panel title={`${v.people} & roles`} sub="Who owns, runs and builds it. Mark one person per role as the main contact.">
          <RolesEditor
            appId={app.id}
            roles={ROLES.map((r) => ({ key: r, label: roleLabel(v, r) }))}
            people={people.map((p) => ({ id: p.id, name: p.fullName, hint: [p.jobTitle, p.isActive ? null : "no longer here"].filter(Boolean).join(" · ") }))}
            positions={positions}
            initial={roleEntries}
            newPersonHref={`/admin/people/new?back=${encodeURIComponent(`/admin/applications/${app.id}`)}`}
          />
        </Panel>
        <Panel title={v.technology} sub="What it runs on today, and what it is moving to.">
          <StackEditor
            appId={app.id}
            techs={techs.map((t) => ({ id: t.id, name: t.name, group: TECH_CATEGORY_LABEL[t.category] }))}
            current={app.stack.filter((s) => s.status === "current").map((s) => s.technologyId)}
            target={app.stack.find((s) => s.status === "target")?.technologyId ?? null}
          />
        </Panel>
        <Panel title={v.integrations} sub="Data this app sends or receives.">
          <div className="flex flex-wrap gap-3 text-[13.5px]">
            <Link href={`/admin/integrations/new?app=${app.id}`} className="btn">
              + Add an integration
            </Link>
            <Link href={`/admin/integrations?app=${app.id}`} className="btn">
              See its integrations
            </Link>
          </div>
        </Panel>
      </div>
    </div>
  );
}

type AppRow = { id: string; code: string; name: string; description: string; businessAreaId: string; tier: number | null; lifecycle: string; sourcing: string; dataTags: string[]; archivedAt: Date | null };

function DetailsFields({ v, areas, app, areaId }: { v: Vocab; areas: { id: string; name: string }[]; app: AppRow | null; areaId?: string }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
      {app && <input type="hidden" name="id" value={app.id} />}
      <Field label="Name">
        <input name="name" required maxLength={120} defaultValue={app?.name} placeholder="Expense Desk" autoComplete="off" className={INPUT} />
      </Field>
      <Field label="Code" hint="short and unique, e.g. EXD">
        <input name="code" required maxLength={16} defaultValue={app?.code} placeholder="EXD" autoComplete="off" className={`${INPUT} font-mono uppercase placeholder:normal-case`} />
      </Field>
      <Field label={v.businessArea}>
        <select name="areaId" required defaultValue={app?.businessAreaId ?? (areas.some((a) => a.id === areaId) ? areaId : "")} className={INPUT}>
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
      <Field label="Description" className="col-span-2">
        <textarea name="description" rows={3} maxLength={2000} defaultValue={app?.description} placeholder="What it does and who uses it" className={`${INPUT} resize-y leading-relaxed`} />
      </Field>
      <Field label="Data it holds" hint="separate with commas, e.g. PII, Financial" className="col-span-2">
        <input name="dataTags" maxLength={400} defaultValue={app?.dataTags.join(", ")} autoComplete="off" className={INPUT} />
      </Field>
      {app && (
        <div className="col-span-2">
          <Check
            name="archived"
            label="Archived"
            hint="No longer in use. It leaves every list, page and score but keeps its history; untick to bring it back."
            defaultChecked={app.archivedAt !== null}
          />
        </div>
      )}
    </div>
  );
}
