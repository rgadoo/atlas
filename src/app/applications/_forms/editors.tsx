/**
 * What an app's pages wrap around the values they show. While editing is off these only show the value; while
 * it is on, clicking the value opens its form in the same spot. Nothing here goes to another page.
 */
import { cache, type ReactNode } from "react";
import { isAdmin } from "@/lib/admin";
import { getVocab } from "@/lib/data";
import { prisma } from "@/lib/db";
import { LIFECYCLE_LABEL, LIFECYCLES, ROLES, rolesStamp, SOURCING_LABEL, SOURCINGS, stackStamp, TIERS } from "@/lib/forms/apps";
import { TECH_CATEGORIES, TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { tierText } from "@/lib/contacts";
import { roleLabel } from "@/lib/vocab";
import { InPlace } from "@/components/in-place";
import { RolesEditor } from "./roles-editor";
import { StackEditor } from "./stack-editor";
import { ValueForm, type ValueInput } from "./value-form";

type Shown = { children?: ReactNode; chip?: boolean; holds?: boolean };
/** What stands where nothing is known and nothing can be typed. */
const Blank = ({ chip, children = "Not known" }: { chip?: boolean; children?: ReactNode }) => (chip ? null : <span className="text-faint">{children}</span>);

export async function EditValue({ children, chip, holds, ...input }: ValueInput & Shown) {
  if (!(await isAdmin())) return children ? chip ? <span className="chip">{children}</span> : children : <Blank chip={chip} />;
  return <InPlace label={input.label} chip={chip} holds={holds} form={<ValueForm {...input} />}>{children}</InPlace>;
}

export const getAreas = cache(() => prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }));

type AppBasics = { id: string; area: { code: string }; tier: number | null; lifecycle: string; sourcing: string };
/** The facts with a fixed list of answers. */
export async function EditChoice({ app, field, ...shown }: { app: AppBasics; field: "area" | "tier" | "lifecycle" | "sourcing" } & Shown) {
  const [v, areas] = await Promise.all([getVocab(), field === "area" ? getAreas() : []]);
  const by = {
    area: { label: v.businessArea, value: areas.find((a) => a.code === app.area.code)?.id ?? "", choices: areas.map((a) => ({ value: a.id, label: a.name })) },
    tier: { label: "Importance", value: String(app.tier ?? ""), choices: [{ value: "", label: "Not set" }, ...TIERS.map((t) => ({ value: String(t), label: tierText(t) }))] },
    lifecycle: { label: "Lifecycle", value: app.lifecycle, choices: LIFECYCLES.map((l) => ({ value: l, label: LIFECYCLE_LABEL[l] })) },
    sourcing: { label: "Built by", value: app.sourcing, choices: SOURCINGS.map((s) => ({ value: s, label: SOURCING_LABEL[s] })) },
  }[field];
  return <EditValue appId={app.id} field={field} {...by} {...shown} />;
}

const getPeopleChoices = cache(async (appId: string) => {
  const [on, people, positions] = await Promise.all([
    prisma.assignment.findMany({ where: { applicationId: appId }, include: { person: { select: { fullName: true } }, position: { select: { title: true } } } }),
    prisma.person.findMany({ where: { OR: [{ isActive: true }, { assignments: { some: { applicationId: appId } } }] }, select: { id: true, fullName: true, jobTitle: true, isActive: true }, orderBy: { fullName: "asc" } }),
    prisma.position.findMany({ where: { status: "open" }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
  ]);
  const name = (a: (typeof on)[number]) => a.person?.fullName ?? a.position?.title ?? "";
  on.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || name(a).localeCompare(name(b)));
  return { on, positions, people: people.map((p) => ({ id: p.id, name: p.fullName, hint: [p.jobTitle, p.isActive ? null : "no longer here"].filter(Boolean).join(" · ") })) };
});

/** Who is in one role. The other roles are not touched, so two people can each change a different one. */
export async function EditRole({ appId, role, children }: { appId: string; role: (typeof ROLES)[number]; children?: ReactNode }) {
  if (!(await isAdmin())) return children || <Blank>Not recorded</Blank>;
  const [d, v] = await Promise.all([getPeopleChoices(appId), getVocab()]);
  const mine = d.on.filter((a) => a.role === role);
  const label = roleLabel(v, role);
  return (
    <InPlace
      label={label}
      holds
      form={
        <RolesEditor
          appId={appId}
          back=""
          only={role}
          was={rolesStamp(mine)}
          roles={[{ key: role, label }]}
          people={d.people}
          positions={d.positions}
          initial={mine.map((a) => ({ role: a.role, personId: a.personId, positionId: a.positionId, isPrimary: a.isPrimary }))}
        />
      }
    >
      {children}
    </InPlace>
  );
}

const getStackChoices = cache(async (appId: string) => {
  const [techs, used] = await Promise.all([
    prisma.technology.findMany({ select: { id: true, name: true, category: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.applicationTechnology.findMany({ where: { applicationId: appId }, select: { technologyId: true, status: true } }),
  ]);
  return { used, techs: techs.map((t) => ({ id: t.id, name: t.name, group: TECH_CATEGORY_LABEL[t.category] })), categories: TECH_CATEGORIES.map((c) => ({ key: c, label: TECH_CATEGORY_LABEL[c] })) };
});

/** What it runs on and what it is moving to; with `only`, just that kind of technology. */
export async function EditStack({ appId, only, label, chip, holds = !chip, children }: { appId: string; only?: "hosting"; label: string } & Shown) {
  if (!(await isAdmin())) return children ? chip ? <span className="chip">{children}</span> : children : <Blank chip={chip}>Not recorded</Blank>;
  const d = await getStackChoices(appId);
  return (
    <InPlace
      label={label}
      holds={holds}
      chip={chip}
      form={
        <StackEditor
          appId={appId}
          back=""
          only={only}
          was={stackStamp(d.used)}
          techs={d.techs}
          categories={d.categories}
          current={d.used.filter((s) => s.status === "current").map((s) => s.technologyId)}
          target={d.used.find((s) => s.status === "target")?.technologyId ?? null}
        />
      }
    >
      {children}
    </InPlace>
  );
}
