import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { getToday } from "@/lib/data";
import { ago, appHref, plural } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Phase } from "@/components/app-header";
import { setLinkStatus } from "./actions";

const GROUPS: { title: string; sub: string; kinds: { kind: string; phase: "MVP" | "Phase 2" | "Placeholder"; what: string }[] }[] = [
  {
    title: "Code & delivery",
    sub: "Commits, builds, tests and deploys",
    kinds: [
      { kind: "github", phase: "MVP", what: "Commits, contributors, PRs, releases, branch protection" },
      { kind: "jenkins", phase: "MVP", what: "Build status, stages, tests, coverage, deploys" },
      { kind: "azure_repos", phase: "Placeholder", what: "Repos still in Azure DevOps" },
      { kind: "azure_pipelines", phase: "Placeholder", what: "Pipelines still in Azure DevOps" },
      { kind: "github_actions", phase: "Placeholder", what: "Workflows run in GitHub" },
    ],
  },
  {
    title: "Security & quality",
    sub: "Scans, vulnerable packages, leaked secrets",
    kinds: [
      { kind: "veracode", phase: "Phase 2", what: "Policy status and findings by severity" },
      { kind: "dependabot", phase: "Phase 2", what: "Vulnerable dependencies and exposed secrets" },
      { kind: "sonarqube", phase: "Placeholder", what: "Quality gate, code smells, duplication" },
    ],
  },
  {
    title: "Support dates & operations",
    sub: "Vendor lifecycles, incidents and uptime",
    kinds: [
      { kind: "endoflife", phase: "MVP", what: "Vendor support and security end dates" },
      { kind: "servicenow", phase: "Placeholder", what: "Incidents, changes, CMDB" },
      { kind: "monitoring", phase: "Placeholder", what: "Uptime, error rate, response time" },
      { kind: "cloud_cost", phase: "Placeholder", what: "Monthly spend per app" },
    ],
  },
  {
    title: "Planning & docs",
    sub: "Work items and documentation",
    kinds: [
      { kind: "jira", phase: "Placeholder", what: "Backlog size, open bugs" },
      { kind: "sharepoint", phase: "Placeholder", what: "Runbooks and architecture docs" },
    ],
  },
];

const LINK_KIND: Record<string, string> = { repository: "repository", pipeline: "pipeline", security_profile: "security profile", service: "service", project: "project", docs: "docs" };

export default async function SourcesPage() {
  await connection();
  const [sources, counts, suggested, today, admin] = await Promise.all([
    prisma.dataSource.findMany(),
    prisma.sourceLink.groupBy({ by: ["dataSourceId", "status"], _count: true }),
    prisma.sourceLink.findMany({ where: { status: "suggested", application: { archivedAt: null } }, include: { application: true, dataSource: true }, orderBy: { createdAt: "asc" } }),
    getToday(),
    isAdmin(),
  ]);
  const byKind = new Map(sources.map((s) => [s.kind as string, s]));
  const count = (id: string, status: string) => counts.find((c) => c.dataSourceId === id && c.status === status)?._count ?? 0;

  return (
    <div>
      <PageHeader eyebrow="Data sources" title="Where the signals come from" sub="Tokens stay in environment variables. Atlas stores only the variable's name." />

      <div className="grid grid-cols-[1fr_380px] gap-5">
        <div className="flex flex-col gap-6">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <div className="mb-3 flex items-baseline gap-3">
                <h2 className="text-[17px] font-semibold">{g.title}</h2>
                <span className="text-[13px] text-mute">{g.sub}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {g.kinds.map(({ kind, phase, what }) => {
                  const s = byKind.get(kind);
                  if (!s) return null;
                  const on = s.status === "connected";
                  const linked = count(s.id, "linked");
                  const sugg = count(s.id, "suggested");
                  return (
                    <div key={kind} className={`rounded-[14px] border p-4 ${on ? "border-line bg-panel" : "border-dashed border-line-2"}`}>
                      <div className="flex items-center gap-2">
                        <span className={`dot ${on ? "bg-active" : s.status === "error" ? "bg-critical" : "bg-na"}`} />
                        <span className="text-[15px] font-semibold">{s.name}</span>
                        <span className="ml-auto"><Phase phase={phase} /></span>
                      </div>
                      <p className="mt-1.5 text-[13px] text-mute">{what}</p>
                      <div className="mt-3 flex flex-col gap-1 font-mono text-[11.5px] text-faint">
                        {on ? (
                          <>
                            {s.secretEnv && <span>token · ${s.secretEnv}</span>}
                            {(linked > 0 || sugg > 0) && (
                              <span>
                                {plural(linked, "app")} linked{sugg ? <span className="text-watch"> · {sugg} suggested</span> : ""}
                              </span>
                            )}
                            {s.lastSyncAt && <span>synced {ago(s.lastSyncAt, today)}</span>}
                          </>
                        ) : (
                          <span>not connected · {phase === "Placeholder" ? "connector not built yet" : "add a token to enable"}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <aside className="panel self-start p-5">
          <div className="mb-1 flex items-baseline">
            <h2 className="text-[17px] font-semibold">Suggested links</h2>
            <span className="ml-auto font-mono text-[13px] text-watch">{suggested.length}</span>
          </div>
          <p className="mb-4 text-[13px] text-mute">Matched by name. Confirm the right ones so their signals count toward the score.</p>
          {suggested.length === 0 && <p className="text-[13.5px] text-mute">All caught up.</p>}
          {suggested.length > 0 && !admin && (
            <Link href="/admin?next=%2Fsources" className="mb-3 block text-[13px] text-faint hover:text-ink">
              Unlock admin to confirm or reject these →
            </Link>
          )}
          <div className="flex flex-col gap-2.5">
            {suggested.map((l) => (
              <div key={l.id} className="rounded-[10px] bg-well p-3">
                <div className="text-[13.5px]">
                  <Link href={appHref(l.application.code)} className="font-semibold hover:text-accent-ink">{l.application.name}</Link>
                  <span className="text-mute"> · {LINK_KIND[l.linkKind]}</span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[12px] text-ink-2">{l.dataSource.name} · {l.externalRef}</div>
                {admin && (
                  <form action={setLinkStatus} className="mt-2.5 flex gap-2">
                    <input type="hidden" name="id" value={l.id} />
                    <button name="status" value="linked" className="btn btn-pri cursor-pointer px-3 py-1 text-[12.5px]">Confirm</button>
                    <button name="status" value="rejected" className="btn cursor-pointer px-3 py-1 text-[12.5px]">Not this app</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
