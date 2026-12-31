import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getAppDetail, getToday, getVocab } from "@/lib/data";
import { concerns, stateOf, verdictOf } from "@/lib/attention";
import { tierText } from "@/lib/contacts";
import { appHref, shortText } from "@/lib/format";
import { UnlockButton } from "@/components/unlock-button";
import { connectionsTab, lower } from "@/lib/vocab";
import { EditChoice, EditStack, EditValue } from "../_forms/editors";
import { AppTabs, type AppTab } from "@/components/app-tabs";

/** One header and one row of tabs for every view of an app; only the content below the tabs changes. */
export default async function AppLayout({ children, params }: LayoutProps<"/applications/[code]">) {
  const { code } = await params;
  const [detail, today, v, admin] = await Promise.all([getAppDetail(code), getToday(), getVocab(), isAdmin()]);
  if (!detail) notFound();
  const { app } = detail;

  const current = app.stack.filter((s) => s.status === "current");
  const hosting = current.filter((s) => s.category === "hosting").map((s) => s.name);
  const named = new Set(app.people.filter((p) => !p.open).map((p) => p.personId)).size;
  // What nobody wrote down yet is a gap, not a problem: the front page leaves it out too.
  const all = concerns(app, today).filter((c) => c.tone !== "info");
  const verdict = verdictOf(app);
  const purpose = shortText(app.description);

  const tabs: AppTab[] = [
    { sub: "", label: "Overview" },
    { sub: "/people", label: v.people, count: named },
    { sub: "/technology", label: connectionsTab(v) },
    { sub: "/pulse", label: "Health and history" },
  ];

  return (
    <div>
      <div className="mb-4 text-[13.5px] text-mute">
        <Link href="/applications" className="hover:text-ink">{v.applications}</Link> /{" "}
        <Link href={`/applications?area=${encodeURIComponent(app.area.code)}`} className="hover:text-ink">{app.area.name}</Link> / <span className="text-ink">{app.name}</span>
      </div>

      <header className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="hidden h-14 min-w-14 flex-none sm:flex items-center justify-center rounded-2xl border border-code-line bg-code-bg px-2 font-mono text-[14px] font-semibold text-code-ink">{app.code}</span>
        <div className="min-w-0 flex-[1_1_240px]">
          <h1 className="text-[26px] leading-tight sm:text-[30px] font-semibold tracking-tight"><EditValue appId={app.id} field="name" label="Name" value={app.name} max={120}>{app.name}</EditValue></h1>
          <div className="mt-1.5 max-w-[760px] text-[15.5px] leading-relaxed text-ink-2">
            {app.description || admin ? <EditValue appId={app.id} field="description" label="Description" value={app.description} long max={2000} placeholder="What it does and who uses it">{purpose}</EditValue> : <span className="text-mute">Nobody has written down what it does yet.</span>}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <EditChoice app={app} field="area" chip><span className="dot" style={{ background: app.area.color }} />{app.area.name}</EditChoice>
            <EditChoice app={app} field="tier" chip>{tierText(app.tier)}</EditChoice>
            {(hosting.length > 0 || admin) && <EditStack appId={app.id} only="hosting" label="Hosting" chip>{hosting.join(", ") || "Hosting not set"}</EditStack>}
            {app.parent && <Link href={appHref(app.parent.code)} className="chip hover:border-faint">Part of {app.parent.name}</Link>}
            <EditChoice app={app} field="lifecycle" chip>{app.lifecycle[0]!.toUpperCase() + app.lifecycle.slice(1)}</EditChoice>
          </div>
        </div>
        <div className="flex flex-none items-center gap-4">
          {!admin && <UnlockButton className="btn max-sm:hidden">Edit this {lower(v.application)}</UnlockButton>}
        </div>
      </header>

      {all.length > 1 ? (
        <details className="group -mt-1 mb-4 text-[15px] text-ink-2">
          <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-2.5 [&::-webkit-details-marker]:hidden">
            {stateOf(app, today)} <span className="link text-[14px]"><span className="group-open:hidden">See all {all.length}</span><span className="hidden group-open:inline">Close</span></span>
          </summary>
          <ul className="mt-2.5 flex flex-col gap-1.5 text-[14.5px]">
            {all.map((c) => (
              <li key={c.text} className="flex items-baseline gap-2.5">
                <span className={`dot relative -top-px ${c.tone === "risk" ? "bg-critical" : c.tone === "warn" ? "bg-watch" : "bg-line-2"}`} />
                <Link href={appHref(app.code, c.tab)} scroll={false} className="hover:text-accent-ink">{c.text}</Link>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="-mt-1 mb-4 text-[15px] text-ink-2">{all[0] ? <Link href={appHref(app.code, all[0].tab)} className="hover:text-accent-ink">{stateOf(app, today)}</Link> : stateOf(app, today)}</p>
      )}
      {verdict && <p className="-mt-2 mb-4 text-[15px] text-ink-2">{verdict} <Link href={`${appHref(app.code, "/pulse")}#reviews`} className="link text-[14px]">Read the review</Link></p>}
      <AppTabs base={appHref(app.code)} tabs={tabs} />
      {admin && <p className="-mt-1 mb-4 text-[13.5px] text-mute">Click a value, or the pencil beside it, to change it right here.</p>}
      {children}
    </div>
  );
}
