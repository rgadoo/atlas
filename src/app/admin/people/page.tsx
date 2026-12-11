import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { plainParams, plural } from "@/lib/format";
import { FilterBar } from "@/components/filter-bar";
import { lower } from "@/lib/vocab";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AdminHeader, AdminTable, CELL, ROW } from "../admin-ui";
import { closePositionAction, fillPositionAction, renamePositionAction } from "./actions";

/** Admin → People & roles: everyone Atlas knows, and the open positions waiting to be filled. */
export default async function AdminPeoplePage({ searchParams }: PageProps<"/admin/people">) {
  await connection();
  await requireAdmin("/admin/people");
  const sp = plainParams(await searchParams);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const status = sp.status === "here" || sp.status === "gone" ? sp.status : "";
  const onApp = sp.apps === "yes" || sp.apps === "no" ? sp.apps : "";
  const [v, everyone, positions, teams] = await Promise.all([
    getVocab(),
    prisma.person.findMany({
      include: { team: true, assignments: { where: { application: { archivedAt: null } }, select: { applicationId: true } } },
      orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    }),
    prisma.position.findMany({
      where: { status: "open" },
      include: { assignments: { include: { application: { select: { id: true, code: true, name: true } } } } },
      orderBy: [{ openedOn: "asc" }, { title: "asc" }],
    }),
    prisma.team.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const active = everyone.filter((p) => p.isActive);
  const teamId = teams.some((t) => t.id === sp.team) ? sp.team : "";
  const people = everyone.filter(
    (p) =>
      (!q || p.fullName.toLowerCase().includes(q.toLowerCase()) || (p.email ?? "").toLowerCase().includes(q.toLowerCase()) || (p.jobTitle ?? "").toLowerCase().includes(q.toLowerCase())) &&
      (!teamId || p.teamId === teamId) &&
      (!status || p.isActive === (status === "here")) &&
      (!onApp || (p.assignments.length > 0) === (onApp === "yes")),
  );
  const filtering = !!(q || teamId || status || onApp);

  return (
    <div className="max-w-[1100px]">
      <AdminHeader
        title={`${v.people} & roles`}
        sub={`${plural(active.length, "person", "people")}${everyone.length > active.length ? ` · ${everyone.length - active.length} no longer here` : ""} · ${plural(positions.length, "open position")}. Who is on which ${lower(v.application)} is set on each ${lower(v.application)}'s form.`}
        right={
          <Link href="/admin/people/new" className="btn btn-pri whitespace-nowrap">
            + Add person
          </Link>
        }
      />


      <FilterBar
        params={sp}
        search={{ key: "q", placeholder: "Find by name, email or title", value: q }}
        filters={[
          ...(teams.length ? [{ key: "team", label: "Team", options: teams.map((t) => ({ value: t.id, label: t.name })), value: teamId }] : []),
          { key: "status", label: "Status", options: [{ value: "here", label: "Here" }, { value: "gone", label: "No longer here" }], value: status },
          { key: "apps", label: "Apps", options: [{ value: "yes", label: "On an app" }, { value: "no", label: "Not on any app" }], value: onApp },
        ]}
        shown={`${plural(people.length, "person", "people")} of ${everyone.length}`}
      />
      <AdminTable head={["Name", "Job title", "Team", "Apps", "Email"]} empty={!people.length && <p className="p-5 text-[13.5px] text-mute">{filtering ? "Nobody matches these filters." : "Nobody yet."}</p>}>
        {people.map((p) => (
          <tr key={p.id} className={`${ROW} ${p.isActive ? "" : "text-faint"}`}>
            <td className={CELL}>
              <Link href={`/admin/people/${p.id}`} className="font-medium text-ink hover:text-accent-ink">
                {p.fullName}
              </Link>
              {!p.isActive && <span className="chip ml-2">No longer here</span>}
            </td>
            <td className={CELL}>{p.jobTitle ?? <span className="text-faint">–</span>}</td>
            <td className={CELL}>{p.team?.name ?? <span className="text-faint">–</span>}</td>
            <td className={`${CELL} font-mono text-[12.5px]`}>{new Set(p.assignments.map((a) => a.applicationId)).size || <span className="text-faint">0</span>}</td>
            <td className={`${CELL} text-mute`}>{p.email ?? <span className="text-faint">–</span>}</td>
          </tr>
        ))}
      </AdminTable>

      <Panel title="Open positions" sub="Fill one and the person takes its place on every app; close it if it won't be filled." className="mt-6">
        {positions.length ? (
          <div className="flex flex-col divide-y divide-line">
            {positions.map((p) => (
              <div key={p.id} className="grid grid-cols-[1fr_auto] items-start gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
                <ActionForm action={renamePositionAction} submit="Rename" submitClass="btn whitespace-nowrap" className="flex items-center gap-x-2 [&>div]:mt-0 [&>div]:flex-none">
                  <input type="hidden" name="id" value={p.id} />
                  <input name="title" defaultValue={p.title} maxLength={120} required aria-label="Position title" className={`${INPUT} min-w-0 max-w-[300px] flex-1 py-1.5 text-[13.5px]`} />
                </ActionForm>
                <div className="flex items-start gap-2">
                  <ActionForm action={fillPositionAction} submit="Mark filled" submitClass="btn whitespace-nowrap" saved="Filled." className="flex items-center gap-2 [&>div]:mt-0">
                    <input type="hidden" name="id" value={p.id} />
                    <select name="personId" required defaultValue="" aria-label={`Who filled ${p.title}`} className={`${INPUT} w-[200px] py-1.5 text-[13.5px]`}>
                      <option value="" disabled>
                        Filled by…
                      </option>
                      {active.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.fullName}
                        </option>
                      ))}
                    </select>
                  </ActionForm>
                  <ConfirmButton action={closePositionAction} fields={{ id: p.id }} label="Close" confirm={`Close the ${p.title} position? It comes off ${plural(p.assignments.length, "app")}.`} />
                </div>
                <div className="col-span-2 flex flex-wrap gap-1.5 text-[12.5px] text-mute">
                  {p.assignments.length ? (
                    p.assignments.map((a) => (
                      <Link key={a.id} href={`/admin/applications/${a.application.id}`} className="chip hover:border-faint">
                        <span className="font-mono text-code-ink">{a.application.code}</span>
                        {a.application.name}
                      </Link>
                    ))
                  ) : (
                    <span className="text-faint">Not on any app.</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[13.5px] text-mute">None. Open one from an app&apos;s form: People &amp; roles → Add → New open position.</p>
        )}
      </Panel>
    </div>
  );
}
