import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { lower } from "@/lib/vocab";
import { AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";

export const generateMetadata = pageTitle((v) => v.businessAreas);

/** Settings → Business areas: the groups apps belong to, in sidebar order. */
export default async function AdminAreasPage() {
  await connection();
  await requireAdmin("/admin/areas");
  const [v, areas] = await Promise.all([
    getVocab(),
    prisma.businessArea.findMany({ include: { _count: { select: { applications: { where: { archivedAt: null } } } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  return (
    <div className="max-w-[980px]">
      <AdminHeader
        title={v.businessAreas}
        sub={`Every ${lower(v.application)} belongs to one. They list in this order in the sidebar.`}
        right={
          <Link href="/admin/areas/new" className="btn btn-pri whitespace-nowrap">
            + Add {lower(v.businessArea)}
          </Link>
        }
      />
      <AdminTable head={["Name", "Code", "Order", v.applications]} empty={!areas.length && <p className="p-5 text-[13.5px] text-mute">None yet.</p>}>
        {areas.map((a) => (
          <tr key={a.id} className={ROW}>
            <td className={CELL}>
              <Link href={`/admin/areas/${a.id}`} className="flex items-center gap-2 font-medium text-ink hover:text-accent-ink">
                <span className="dot" style={{ background: a.color }} />
                {a.name}
              </Link>
            </td>
            <td className={`${CELL} font-mono text-[12.5px] text-code-ink`}>{a.code}</td>
            <td className={`${CELL} font-mono text-[12.5px]`}>{a.sortOrder}</td>
            <td className={`${CELL} font-mono text-[12.5px]`}>{a._count.applications || <span className="text-faint">0</span>}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
