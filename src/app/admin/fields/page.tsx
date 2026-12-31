import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { factKey } from "@/lib/facts/fields";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { TYPE_LABEL } from "@/lib/facts/values";
import { lower } from "@/lib/vocab";
import { AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";

export const generateMetadata = pageTitle("Facts to keep");

/** Settings → Fields: the facts people added about every app. */
export default async function AdminFieldsPage() {
  await connection();
  await requireAdmin("/admin/fields");
  const [v, fields, apps] = await Promise.all([
    getVocab(),
    prisma.customField.findMany({ include: { _count: { select: { values: { where: { application: { archivedAt: null } } } } } }, orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { sortOrder: "asc" }, { label: "asc" }] }),
    prisma.application.count({ where: { archivedAt: null } }),
  ]);
  return (
    <div className="max-w-[980px]">
      <AdminHeader
        title="Fields"
        sub={`A new question about every ${lower(v.application)}? Add a field. It can be filtered, grouped and downloaded straight away.`}
        right={<Link href="/admin/fields/new" className="btn btn-pri whitespace-nowrap">+ Add a field</Link>}
      />
      <AdminTable
        head={["Name", "Heading", "Kind of answer", "Answered"]}
        empty={!fields.length && <p className="p-5 text-[14px] text-mute">None yet. Importing a spreadsheet can also turn its columns into fields.</p>}
      >
        {fields.map((f) => (
          <tr key={f.id} className={ROW}>
            <td className={CELL}>
              <Link href={`/admin/fields/${f.id}`} className={`font-medium hover:text-accent-ink ${f.archivedAt ? "text-faint" : "text-ink"}`}>{f.label}</Link>
              {f.archivedAt && <span className="ml-2 text-faint">archived</span>}
            </td>
            <td className={CELL}>{f.groupName}</td>
            <td className={CELL}>{TYPE_LABEL[f.type]}</td>
            <td className={CELL}>{f._count.values} of {apps}{!f.archivedAt && <Link href={`/data/type?field=${encodeURIComponent(factKey(f.key))}`} className="link ml-3">Fill in</Link>}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
