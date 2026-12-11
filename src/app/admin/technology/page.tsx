import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getToday, getVocab } from "@/lib/data";
import { monthYear, plainParams, plural } from "@/lib/format";
import { TECH_CATEGORIES, TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { FilterBar } from "@/components/filter-bar";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";

/** Admin → Technology: every technology and version, with the support dates behind the runway. */
export default async function AdminTechPage({ searchParams }: PageProps<"/admin/technology">) {
  await connection();
  await requireAdmin("/admin/technology");
  const sp = plainParams(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const category = (TECH_CATEGORIES as string[]).includes(sp.category ?? "") ? (sp.category as (typeof TECH_CATEGORIES)[number]) : undefined;
  const use = sp.use === "used" || sp.use === "unused" ? sp.use : "";
  const [v, today, all] = await Promise.all([
    getVocab(),
    getToday(),
    prisma.technology.findMany({
      where: {
        ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { vendor: { contains: q, mode: "insensitive" as const } }] } : {}),
        ...(category ? { category } : {}),
      },
      include: { _count: { select: { usedBy: { where: { status: "current", application: { archivedAt: null } } } } } },
      orderBy: [{ category: "asc" }, { family: "asc" }, { name: "asc" }],
    }),
  ]);
  const techs = all.filter((t) => !use || (t._count.usedBy > 0) === (use === "used"));

  return (
    <div className="max-w-[1100px]">
      <AdminHeader
        title={v.technology}
        sub={`${plural(techs.length, "technology", "technologies")}. Support dates drive the runway and the out-of-support warnings.`}
        right={
          <Link href="/admin/technology/new" className="btn btn-pri whitespace-nowrap">
            + Add technology
          </Link>
        }
      />
      <FilterBar
        params={sp}
        search={{ key: "q", placeholder: "Find by name or vendor", value: q }}
        filters={[
          { key: "category", label: "Category", options: TECH_CATEGORIES.map((c) => ({ value: c, label: TECH_CATEGORY_LABEL[c] })), value: category ?? "" },
          { key: "use", label: "Use", options: [{ value: "used", label: "Used by an app" }, { value: "unused", label: "Not used" }], value: use },
        ]}
      />
      <AdminTable head={["Name", "Category", "Vendor", "Support ends", "Apps"]} empty={!techs.length && <p className="p-5 text-[13.5px] text-mute">{q || category || use ? "Nothing matches these filters." : "None yet."}</p>}>
        {techs.map((t) => {
          const last = lastSupportDay(t);
          const st = supportStatus(t, today);
          return (
            <tr key={t.id} className={ROW}>
              <td className={CELL}>
                <Link href={`/admin/technology/${t.id}`} className="font-medium text-ink hover:text-accent-ink">
                  {t.name}
                </Link>
                {t.isLts && <span className="chip ml-2">LTS</span>}
              </td>
              <td className={CELL}>{TECH_CATEGORY_LABEL[t.category]}</td>
              <td className={CELL}>{t.vendor ?? <span className="text-faint">–</span>}</td>
              <td className={`${CELL} ${st === "ended" ? "text-critical" : st === "cliff" ? "text-watch" : ""}`}>{last ? monthYear(last) : <span className="text-faint">Not known</span>}</td>
              <td className={`${CELL} font-mono text-[12.5px]`}>{t._count.usedBy || <span className="text-faint">0</span>}</td>
            </tr>
          );
        })}
      </AdminTable>
    </div>
  );
}
