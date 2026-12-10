import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppDetail, getToday } from "@/lib/data";
import { M, READINESS, readinessMetric } from "@/lib/metrics";
import { ago, dayMonth, daysBetween, plural } from "@/lib/format";
import { AppTabs } from "@/components/app-tabs";
import { AppHeaderSmall, Phase } from "@/components/app-header";
import { Empty, Sparkline } from "@/components/ui";

type Tone = "ok" | "warn" | "risk" | "none";
const TONE_TEXT: Record<Tone, string> = { ok: "text-ink", warn: "text-watch", risk: "text-critical", none: "text-ink" };

// Signal details come from outside tools: read only the fields that are really there.
type Stage = { name: string; result: string; seconds: number };
function parseBuild(v: unknown): { number: number | null; stages: Stage[]; recent: string[] } | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  const stages = Array.isArray(d.stages)
    ? d.stages
        .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
        .map((x) => ({ name: String(x.name ?? "Stage"), result: String(x.result ?? "unknown"), seconds: Number.isFinite(Number(x.seconds)) ? Number(x.seconds) : 0 }))
    : [];
  const recent = Array.isArray(d.recent) ? d.recent.map(String).slice(-20) : [];
  return { number: Number.isFinite(Number(d.number)) ? Number(d.number) : null, stages, recent };
}
function parseCounts(v: unknown): Record<string, number> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number.isFinite(Number(x)) ? Math.max(0, Number(x)) : 0]));
}
function parseDate(v: unknown): Date | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function Tile({ label, value, sub, tone = "none", connect }: { label: string; value?: React.ReactNode; sub?: React.ReactNode; tone?: Tone; connect?: string }) {
  return (
    <div className={`rounded-[14px] border p-4 ${connect ? "border-dashed border-line-2" : "border-line bg-panel"}`}>
      <div className="lbl">{label}</div>
      {connect ? (
        <>
          <div className="mt-2 text-[22px] text-faint">—</div>
          <div className="text-[13px] text-mute">{connect} not connected</div>
        </>
      ) : (
        <>
          <div className={`mt-1.5 text-[24px] font-semibold ${TONE_TEXT[tone]}`}>{value ?? "—"}</div>
          <div className="text-[13px] text-mute">{sub}</div>
        </>
      )}
    </div>
  );
}

function Section({ title, source, phase, right, children, dashed }: { title: string; source: string; phase: "MVP" | "Phase 2" | "Placeholder"; right?: React.ReactNode; children: React.ReactNode; dashed?: boolean }) {
  return (
    <section className={`rounded-[14px] border p-5 ${dashed ? "border-dashed border-line-2" : "border-line bg-panel"}`}>
      <header className="mb-4 flex items-center gap-2">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <span className="chip text-[11px]">{source}</span>
        <Phase phase={phase} />
        {right && <span className="ml-auto truncate pl-2 text-[12.5px] whitespace-nowrap text-mute">{right}</span>}
      </header>
      {children}
    </section>
  );
}

const fmtDuration = (s: number) => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`;

export default async function PulsePage({ params }: PageProps<"/applications/[code]/pulse">) {
  const { code } = await params;
  const [detail, today] = await Promise.all([getAppDetail(code), getToday()]);
  if (!detail) notFound();
  const { app, signals, notes, links } = detail;
  const s = (m: string) => signals.get(m);
  const n = (m: string) => {
    const v = s(m)?.valueNum;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };

  const build = s(M.lastBuild);
  const buildDetail = parseBuild(build?.detail);
  const passed = n(M.testsPassed), failed = n(M.testsFailed), flaky = n(M.testsFlaky), skipped = n(M.testsSkipped);
  const total = (passed ?? 0) + (failed ?? 0);
  const passPct = total ? Math.round(((passed ?? 0) / total) * 1000) / 10 : null;
  const coverage = n(M.coveragePct);
  const policy = s(M.veracodePolicy);
  const findings = parseCounts(s(M.veracodeFindings)?.detail);
  const deps = s(M.depsAlerts);
  const depsDetail = parseCounts(deps?.detail);
  const deploy = s(M.deployVersion);
  const deployedAt = parseDate((deploy?.detail as { deployedAt?: unknown } | null)?.deployedAt);
  const deployedDaysAgo = deployedAt ? daysBetween(deployedAt, today) : null;
  const deployedLabel = deployedDaysAgo === null ? undefined : deployedDaysAgo <= 0 ? "Today" : `${plural(deployedDaysAgo, "day")} ago`;
  const successRate = n(M.successRate30d);
  const medianDuration = n(M.medianDuration);
  const live = new Set(links.filter((l) => l.status === "linked").map((l) => l.dataSource.kind)).size;
  const policyLabel = policy?.valueText === "pass" ? "Passed" : policy?.valueText === "conditional" ? "Conditional pass" : policy?.valueText === "fail" ? "Did not pass" : null;
  const readiness = READINESS.map((r) => ({ ...r, sig: s(readinessMetric(r.key)) }));
  const done = readiness.filter((r) => r.sig?.status === "ok").length;
  const { pulseAlert } = detail;
  const repo = links.find((l) => l.linkKind === "repository" && l.status === "linked");
  const pipeline = links.find((l) => l.linkKind === "pipeline" && l.status === "linked");

  return (
    <div>
      <AppHeaderSmall
        app={app}
        crumb="Pulse 360"
        sub="Every signal about this app, from every tool, in one place"
        right={<span className="text-[13px] text-mute">{plural(live, "source")} linked{build ? ` · synced ${ago(build.capturedAt, today)}` : ""}</span>}
      />
      <AppTabs code={app.code} active="pulse" noteCount={notes.length} alert={pulseAlert} />

      <div className="mb-5 grid grid-cols-4 gap-3">
        <Tile label="Build" value={build ? (build.valueText === "success" ? "Passing" : build.valueText === "unstable" ? "Unstable" : "Failing") : undefined} tone={(build?.status as Tone) ?? "none"} sub={buildDetail ? (buildDetail.number !== null ? `Jenkins #${buildDetail.number}` : "Jenkins") : "No pipeline linked"} />
        <Tile label="Tests" value={passPct !== null ? `${passPct}% pass` : undefined} sub={total ? `${total.toLocaleString()} tests · JUnit` : "No test results"} />
        <Tile label="Coverage" value={coverage !== null ? `${coverage}%` : undefined} tone={coverage !== null && coverage < 70 ? "warn" : "none"} sub="Jenkins coverage report" />
        <Tile label="Veracode policy" value={policyLabel ?? undefined} tone={(policy?.status as Tone) ?? "none"} sub={findings ? `${findings.high ?? 0} high findings` : "No security profile"} />
        <Tile label="Dependencies" value={deps ? `${deps.valueNum} alerts` : undefined} tone={(deps?.status as Tone) ?? "none"} sub={depsDetail ? `Dependabot · ${depsDetail.critical ?? 0} critical` : "No repository"} />
        <Tile label="Last prod deploy" value={deployedLabel} sub={deploy ? `${deploy.valueText} · Jenkins` : "No deploys recorded"} />
        <Tile label="Open incidents" connect="ServiceNow" />
        <Tile label="Uptime · 30d" connect="Monitoring" />
      </div>

      <div className="grid grid-cols-[1fr_400px] gap-5">
        <div className="flex min-w-0 flex-col gap-5">
          <Section title="CI/CD pipeline" source="Jenkins" phase="MVP" right={buildDetail ? [pipeline?.externalRef ?? "main", buildDetail.number !== null ? `build #${buildDetail.number}` : null, ago(build!.capturedAt, today)].filter(Boolean).join(" · ") : undefined}>
            {buildDetail ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  {buildDetail.stages.map((st) => {
                    const c = st.result === "passed" ? "border-t-active" : st.result === "failed" ? "border-t-critical" : "border-t-na";
                    return (
                      <div key={st.name} className={`rounded-[10px] border-t-2 bg-[#0f1216] p-3 ${c}`}>
                        <div className="flex items-center gap-2 text-[14px] font-medium">
                          <span className={`flex size-4 items-center justify-center rounded-full text-[10px] text-bg ${st.result === "passed" ? "bg-active" : st.result === "failed" ? "bg-critical" : "bg-na"}`}>
                            {st.result === "passed" ? "✓" : st.result === "failed" ? "!" : "…"}
                          </span>
                          {st.name}
                        </div>
                        <div className="mt-1 font-mono text-[12px] text-faint">{st.result === "awaiting" ? "awaiting approval" : st.result === "skipped" ? "skipped" : fmtDuration(st.seconds)}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="lbl mt-5 mb-2">Last 20 builds</div>
                <div className="flex gap-1">
                  {buildDetail.recent.map((r, i) => (
                    <div key={i} className={`h-6 flex-1 rounded ${r === "success" ? "bg-[#2e7d4f]" : r === "unstable" ? "bg-watch" : "bg-[#a8453c]"}`} title={r} />
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-3">
                  <div><div className="lbl">Success rate · 30d</div><div className="text-[22px] font-semibold">{successRate === null ? "—" : `${successRate}%`}</div></div>
                  <div><div className="lbl">Median duration</div><div className="text-[22px] font-semibold">{medianDuration === null ? "—" : fmtDuration(medianDuration)}</div></div>
                  <div><div className="lbl">Builds per week</div><div className="text-[22px] font-semibold">{n(M.buildsPerWeek)}</div></div>
                </div>
              </>
            ) : (
              <Empty>No Jenkins job linked to this app yet. Jobs are linked once the Jenkins connector runs.</Empty>
            )}
          </Section>

          <Section title="Security" source="Veracode + GitHub" phase="Phase 2" right={policy ? `Last scan ${dayMonth(policy.capturedAt)}` : undefined}>
            {findings || deps ? (
              <div className="grid grid-cols-2 gap-5">
                <div>
                  {policyLabel && <span className={`chip mb-4 ${policy!.status === "risk" ? "chip-risk" : policy!.status === "warn" ? "chip-warn" : "chip-ok"}`}>Policy: {policyLabel}</span>}
                  {findings &&
                    (["veryHigh", "high", "medium", "low"] as const).map((k) => {
                      const max = Math.max(1, ...Object.values(findings));
                      const color = k === "veryHigh" || k === "high" ? "bg-critical" : k === "medium" ? "bg-watch" : "bg-good";
                      return (
                        <div key={k} className="flex items-center gap-3 py-1 text-[13.5px]">
                          <span className="w-20 text-ink-2">{k === "veryHigh" ? "Very high" : k[0]!.toUpperCase() + k.slice(1)}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className={`h-full ${color}`} style={{ width: `${((findings[k] ?? 0) / max) * 100}%` }} /></div>
                          <span className="w-6 text-right font-mono text-[12.5px]">{findings[k] ?? 0}</span>
                        </div>
                      );
                    })}
                  {!findings && <Empty>No Veracode profile linked.</Empty>}
                </div>
                <div className="grid grid-cols-2 gap-2.5 self-start">
                  <div className="rounded-[10px] bg-[#0f1216] p-3"><div className="lbl">Dependabot</div><div className="mt-1 text-[14px]">{deps ? <>{deps.valueNum} · <span className="text-critical">{depsDetail?.critical ?? 0} critical</span></> : "—"}</div></div>
                  <div className="rounded-[10px] bg-[#0f1216] p-3"><div className="lbl">Secret scanning</div><div className={`mt-1 text-[14px] ${n(M.secretsExposed) ? "text-critical" : "text-active"}`}>{n(M.secretsExposed) ?? "—"} exposed</div></div>
                </div>
              </div>
            ) : (
              <Empty>No security source linked to this app yet.</Empty>
            )}
          </Section>

          <Section title="Deployments & delivery" source="Jenkins + GitHub" phase="Phase 2" right="DORA metrics">
            {deploy ? (
              <div className="rounded-[10px] border border-[#4f6214] bg-[#151a0c] p-3 text-[14px]">
                <div className="lbl text-accent">Prod</div>
                <div className="font-mono text-[16px]">{deploy.valueText}</div>
                <div className="text-[12.5px] text-mute">{deployedLabel ?? ""}</div>
              </div>
            ) : (
              <Empty>No deployments recorded.</Empty>
            )}
            <p className="mt-3 text-[12.5px] text-faint">Dev and test versions, deploy frequency, lead time, change failure rate and time to restore arrive with the Phase 2 connectors.</p>
          </Section>
        </div>

        <div className="flex flex-col gap-5">
          <Section title="Code activity" source="GitHub" phase="MVP" right={repo?.externalRef}>
            {repo && app.activity.status === "not_synced" ? (
              <Empty>Repository linked. Activity appears after the first GitHub sync.</Empty>
            ) : repo ? (
              <>
                <Sparkline values={app.activity.weekly} width={340} height={40} color="var(--color-accent)" />
                <div className="mt-3 grid grid-cols-3">
                  <div><div className="lbl">Commits · 90d</div><div className="text-[20px] font-semibold">{app.activity.commits90d}</div></div>
                  <div><div className="lbl">PRs open</div><div className="text-[20px] font-semibold">{n(M.prsOpen)}</div></div>
                  <div><div className="lbl">Contributors</div><div className="text-[20px] font-semibold">{n(M.contributors90d)}</div></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="chip"><span className={`dot ${s(M.branchProtection)?.valueText === "on" ? "bg-active" : "bg-watch"}`} />Branch protection {s(M.branchProtection)?.valueText ?? "unknown"}</span>
                  {s(M.lastRelease) && <span className="chip">Last release {s(M.lastRelease)!.valueText}</span>}
                </div>
              </>
            ) : (
              <Empty>No repository linked yet. Repositories are linked once the GitHub connector runs.</Empty>
            )}
          </Section>

          <Section title="Tests & quality" source="Jenkins" phase="MVP">
            {total ? (
              <div className="grid grid-cols-2 gap-y-3 text-[14px]">
                <div><div className="lbl">Passed</div><div className="text-[20px] font-semibold">{passed?.toLocaleString()}</div></div>
                <div><div className="lbl">Failed</div><div className={`text-[20px] font-semibold ${failed ? "text-critical" : ""}`}>{failed}</div></div>
                <div><div className="lbl">Flaky</div><div className={`text-[20px] font-semibold ${flaky ? "text-watch" : ""}`}>{flaky}</div></div>
                <div><div className="lbl">Skipped</div><div className="text-[20px] font-semibold">{skipped}</div></div>
              </div>
            ) : (
              <Empty>No test results yet.</Empty>
            )}
            <div className="mt-4 flex items-center justify-between rounded-[10px] border border-dashed border-line-2 px-3 py-2.5 text-[13.5px] text-mute">
              Code quality gate · SonarQube <span className="text-faint">not connected</span>
            </div>
          </Section>

          <Section title="Operations" source="ServiceNow · monitoring" phase="Placeholder" dashed>
            <p className="text-[13.5px] text-mute">Open incidents, changes, uptime and error rate appear here once ServiceNow or a monitoring tool is connected.</p>
            <Link href="/sources" className="link mt-3 block text-[13px]">See planned connectors →</Link>
          </Section>

          <Section title="Readiness" source="Manual" phase="MVP" right={`${done} of ${READINESS.length} done`}>
            {readiness.every((r) => !r.sig) ? (
              <Empty>Not reviewed yet. The checklist is filled in during an assessment.</Empty>
            ) : (
              <ul className="flex flex-col gap-2 text-[14px]">
                {readiness.map((r) => {
                  const st = (r.sig?.status ?? "none") as Tone;
                  return (
                    <li key={r.key} className="flex items-center gap-2.5">
                      <span className={`flex size-[18px] flex-none items-center justify-center rounded-full text-[11px] text-bg ${st === "ok" ? "bg-active" : st === "warn" ? "bg-watch" : st === "risk" ? "bg-critical" : "bg-na"}`}>
                        {st === "ok" ? "✓" : st === "warn" ? "!" : st === "risk" ? "×" : "·"}
                      </span>
                      {r.label}
                      <span className="ml-auto text-[12.5px] text-mute">{r.sig?.valueText ?? "not checked"}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
