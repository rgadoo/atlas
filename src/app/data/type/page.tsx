import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getCustomFields, getPortfolio, getVocab } from "@/lib/data";
import type { AppSummary } from "@/lib/portfolio";
import { fieldLabel } from "@/lib/changes";
import { fullDate, plainParams, plural } from "@/lib/format";
import { factKey } from "@/lib/facts/fields";
import { NOT_APPLICABLE, type FieldType } from "@/lib/facts/values";
import { TYPED } from "@/lib/forms/answers";
import { lower } from "@/lib/vocab";
import { FilterBar } from "@/components/filter-bar";
import { FormHeader } from "@/components/form-header";
import { Empty } from "@/components/ui";
import { AnswerGrid } from "./answer-grid";

type Fact = { key: string; label: string; help: string; group: string; type: FieldType; required?: boolean; choices: { value: string; label: string }[] | null; read: (a: AppSummary) => { value: string; note?: string } };

export const generateMetadata = pageTitle("Type it in");

/** One fact for every app in one list. Without ?field it shows every fact and how complete it is. */
export default async function TypePage({ searchParams }: PageProps<"/data/type">) {
  await connection();
  const sp = plainParams(await searchParams);
  const query = new URLSearchParams(sp);
  query.delete("saved");
  const here = query.size ? `/data/type?${query}` : "/data/type";
  await requireAdmin(here);
  const [apps, custom, v, areas, feeds] = await Promise.all([
    getPortfolio(),
    getCustomFields(),
    getVocab(),
    prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }),
    prisma.dataFeed.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const areaId = new Map(areas.map((a) => [a.code, a.id]));
  const facts: Fact[] = [
    ...TYPED.map((t): Fact => ({
      ...t,
      label: t.key === "area" ? v.businessArea : fieldLabel(t.key, v),
      help: "",
      group: "Basics",
      choices: t.key === "area" ? areas.map((a) => ({ value: a.id, label: a.name })) : (t.choices ?? null),
      read: (a) => ({ value: t.key === "area" ? (areaId.get(a.area.code) ?? "") : t.key === "tier" ? String(a.tier ?? "") : t.key === "lifecycle" ? a.lifecycle : t.key === "sourcing" ? a.sourcing : a.description }),
    })),
    ...custom.map((f): Fact => ({
      key: factKey(f.key),
      label: f.label,
      help: f.help,
      group: f.groupName,
      type: f.type,
      choices: f.type === "choice" || f.type === "yes_no" ? [...(f.type === "choice" ? f.options : ["Yes", "No"]), NOT_APPLICABLE].map((o) => ({ value: o, label: o })) : null,
      read: (a) => ({ value: a.facts[f.key]?.value ?? "", note: a.facts[f.key] && `${a.facts[f.key]!.source}, ${fullDate(a.facts[f.key]!.asOf)}` }),
    })),
  ];
  const from = (sp.from ?? "").slice(0, 80);
  const fact = facts.find((f) => f.key === sp.field);

  if (!fact)
    return (
      <div>
        <FormHeader
          in={{ href: "/data", label: "Add data" }}
          title="What do you want to fill in?"
          sub={`Pick a fact and type it for every ${lower(v.application)} in one list.`}
          right={<Link href={`/admin/fields/new?back=${encodeURIComponent(here)}`} className="btn">+ Something not listed</Link>}
        />
        {apps.length === 0 && <Empty>No {lower(v.applications)} yet. <Link className="link" href="/import">Upload your list first</Link></Empty>}
        {apps.length > 0 && [...new Set(facts.map((f) => f.group))].map((group) => (
          <section key={group} className="mb-7">
            <h2 className="mb-3 text-[17px] font-semibold">{group}</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
              {facts.filter((f) => f.group === group).map((f) => {
                const have = apps.filter((a) => f.read(a).value).length;
                return (
                  <Link key={f.key} href={`/data/type?${new URLSearchParams({ field: f.key, ...(from ? { from } : {}) })}`} className="panel flex flex-col p-4 hover:border-accent-line">
                    <span className="flex-1 text-[15px] font-medium">{f.label}</span>
                    <span className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full bg-good" style={{ width: `${(have / apps.length) * 100}%` }} /></span>
                    <span className="mt-1.5 text-[13px] text-mute">{have === apps.length ? "Known for all" : `${apps.length - have} missing of ${apps.length}`}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
        <p className="text-[14px] text-mute">{v.people}, {lower(v.technology)} and {lower(v.integrations)} are filled in on each {lower(v.application)}’s own tabs, or from a spreadsheet.</p>
      </div>
    );

  const fArea = areas.find((a) => a.code === sp.area)?.code ?? "";
  const missing = sp.show === "missing";
  const list = apps
    .filter((a) => (!fArea || a.area.code === fArea) && (!missing || !fact.read(a).value))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ id: a.id, code: a.code, name: a.name, ...fact.read(a) }));
  return (
    <div>
      <FormHeader in={{ href: "/data/type", label: "All facts" }} title={fact.label} sub={fact.help || `One answer per ${lower(v.application)}. Leave a box empty if it isn’t known.`} />
      <FilterBar
        params={Object.fromEntries(query)}
        filters={[
          { key: "area", label: v.businessArea, options: areas.map((a) => ({ value: a.code, label: a.name })), value: fArea },
          { key: "show", label: "Answer", options: [{ value: "missing", label: "Only missing" }], value: missing ? "missing" : "" },
        ]}
        shown={`${plural(list.length, lower(v.application), lower(v.applications))} of ${apps.length}`}
      />
      {/* The same grid whatever the filters show, so typed answers aren't lost by filtering. */}
      <AnswerGrid key={fact.key} field={{ key: fact.key, label: fact.label, type: fact.type, choices: fact.choices, required: !!fact.required }} apps={list} saved={Object.fromEntries(apps.map((a) => [a.id, fact.read(a).value]))} feeds={feeds.map((f) => f.name)} from={from} back={here} appLabel={v.application} empty={missing ? "Nothing is missing here." : `No ${lower(v.applications)} match.`} />
    </div>
  );
}
