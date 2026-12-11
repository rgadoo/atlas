import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { plainParams, plural } from "@/lib/format";
import { LIFECYCLE_LABEL, LIFECYCLES } from "@/lib/forms/apps";
import { FilterBar } from "@/components/filter-bar";
import { lower } from "@/lib/vocab";
import { AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";

/** Admin → Applications: every app, archived ones included, each opening its form. */
export default async function AdminAppsPage({ searchParams }: PageProps<"/admin/applications">) {
  await connection();
  await requireAdmin("/admin/applications");
  const sp = plainParams(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const lifecycle = (LIFECYCLES as string[]).includes(sp.lifecycle ?? "") ? (sp.lifecycle as (typeof LIFECYCLES)[number]) : undefined;
  const status = sp.status === "archived" || sp.status === "active" ? sp.status : "";
  const [v, areas] = await Promise.all([getVocab(), prisma.businessArea.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  const areaId = areas.some((a) => a.id === sp.area) ? sp.area : undefined;
  const apps = await prisma.application.findMany({
    where: {
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { code: { contains: q, mode: "insensitive" as const } }] } : {}),
      ...(areaId ? { businessAreaId: areaId } : {}),
      ...(lifecycle ? { lifecycle } : {}),
      ...(status === "archived" ? { archivedAt: { not: null } } : status === "active" ? { archivedAt: null } : {}),
    },
    include: { businessArea: true, _count: { select: { assignments: true, stack: { where: { status: "current" } } } } },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  });
  const archived = apps.filter((a) => a.archivedAt).length;

  return (
    <div className="max-w-[1100px]">
      <AdminHeader
        title={v.applications}
        sub={`${plural(apps.length - archived, lower(v.application), lower(v.applications))}${archived ? ` · ${archived} archived` : ""}. Pick one to change it.`}
        right={
          <Link href="/admin/applications/new" className="btn btn-pri whitespace-nowrap">
            + Add {lower(v.application)}
          </Link>
        }
      />
      <FilterBar
        params={sp}
        search={{ key: "q", placeholder: "Find by name or code", value: q }}
        filters={[
          { key: "area", label: v.businessArea, options: areas.map((a) => ({ value: a.id, label: a.name })), value: areaId ?? "" },
          { key: "lifecycle", label: "Lifecycle", options: LIFECYCLES.map((l) => ({ value: l, label: LIFECYCLE_LABEL[l] })), value: lifecycle ?? "" },
          { key: "status", label: "Status", options: [{ value: "active", label: "In use" }, { value: "archived", label: "Archived" }], value: status },
        ]}
      />
      <AdminTable
        head={["Code", "Name", v.businessArea, "Tier", "Lifecycle", v.people, v.technology]}
        empty={!apps.length && <p className="p-5 text-[13.5px] text-mute">{q || areaId || lifecycle || status ? "Nothing matches these filters." : `No ${lower(v.applications)} yet. Add one, or load a spreadsheet on the Import page.`}</p>}
      >
        {apps.map((a) => (
          <tr key={a.id} className={`${ROW} ${a.archivedAt ? "text-faint" : ""}`}>
            <td className={CELL}>
              <span className="font-mono text-[12.5px] text-code-ink">{a.code}</span>
            </td>
            <td className={CELL}>
              <Link href={`/admin/applications/${a.id}`} className="font-medium text-ink hover:text-accent-ink">
                {a.name}
              </Link>
              {a.archivedAt && <span className="chip ml-2">Archived</span>}
            </td>
            <td className={CELL}>
              <span className="flex items-center gap-1.5">
                <span className="dot" style={{ background: a.businessArea.color }} />
                {a.businessArea.name}
              </span>
            </td>
            <td className={CELL}>{a.tier ?? <span className="text-faint">–</span>}</td>
            <td className={CELL}>{LIFECYCLE_LABEL[a.lifecycle]}</td>
            <td className={`${CELL} font-mono text-[12.5px]`}>{a._count.assignments || <span className="text-faint">0</span>}</td>
            <td className={`${CELL} font-mono text-[12.5px]`}>{a._count.stack || <span className="text-faint">0</span>}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
