import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { plainParams, plural } from "@/lib/format";
import { FilterBar } from "@/components/filter-bar";
import { uuid } from "@/lib/forms/common";
import { METHOD_LABEL, METHODS } from "@/lib/forms/catalog";
import { AddedNote, AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";

/** Admin → Integrations: every flow of data, optionally just one app's (?app=<id>). */
export default async function AdminIntegrationsPage({ searchParams }: PageProps<"/admin/integrations">) {
  await connection();
  await requireAdmin("/admin/integrations");
  const sp = plainParams(await searchParams);
  const appId = uuid(sp.app);
  const method = (METHODS as string[]).includes(sp.method ?? "") ? (sp.method as (typeof METHODS)[number]) : undefined;
  const [v, apps, flows] = await Promise.all([
    getVocab(),
    prisma.application.findMany({ where: { OR: [{ integrationsFrom: { some: {} } }, { integrationsTo: { some: {} } }, ...(appId ? [{ id: appId }] : [])] }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    prisma.integration.findMany({
      where: { ...(appId ? { OR: [{ fromApplicationId: appId }, { toApplicationId: appId }] } : {}), ...(method ? { method } : {}) },
      include: { fromApplication: true, toApplication: true, fromExternal: true, toExternal: true, ownerTeam: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const app = apps.find((a) => a.id === appId) ?? null;
  const endName = (a: { name: string; archivedAt: Date | null } | null, e: { name: string } | null) => (a ? `${a.name}${a.archivedAt ? " (archived)" : ""}` : `${e?.name ?? "?"} · outside`);

  return (
    <div className="max-w-[1100px]">
      <AdminHeader
        title={app ? `${v.integrations}: ${app.name}` : v.integrations}
        sub={`${plural(flows.length, "flow")}. Each is one hop of data from a sender to a receiver.`}
        right={
          <>
            <Link href={`/admin/integrations/new${app ? `?app=${app.id}` : ""}`} className="btn btn-pri whitespace-nowrap">
              + Add integration
            </Link>
          </>
        }
      />
      <FilterBar
        params={sp}
        filters={[
          { key: "app", label: v.application, options: apps.map((a) => ({ value: a.id, label: `${a.name} (${a.code})` })), value: appId ?? "" },
          { key: "method", label: "Method", options: METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] })), value: method ?? "" },
        ]}
      />
      <AddedNote show={sp.added === "1"}>Added. It shows on the Integrations tab of each app it touches, and on the map.</AddedNote>
      <AdminTable head={["From", "To", "How", "How often", "Owning team"]} empty={!flows.length && <p className="p-5 text-[13.5px] text-mute">None yet.</p>}>
        {flows.map((f) => (
          <tr key={f.id} className={ROW}>
            <td className={CELL}>
              <Link href={`/admin/integrations/${f.id}`} className="font-medium text-ink hover:text-accent-ink">
                {endName(f.fromApplication, f.fromExternal)}
              </Link>
            </td>
            <td className={CELL}>→ {endName(f.toApplication, f.toExternal)}</td>
            <td className={CELL}>{METHOD_LABEL[f.method]}</td>
            <td className={CELL}>{f.frequency || <span className="text-faint">–</span>}</td>
            <td className={CELL}>{f.ownerTeam?.name ?? <span className="text-faint">–</span>}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
