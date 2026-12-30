import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getAppDetail, getToday, getVocab } from "@/lib/data";
import { appHref } from "@/lib/format";
import { appSupport, SUPPORT_BAND } from "@/lib/coverage";
import { AppEditButton } from "@/components/app-edit-button";
import { lower } from "@/lib/vocab";
import { AppTabs, type AppTab } from "@/components/app-tabs";
import { ScoreRing } from "@/components/ui";

/** One header and one row of tabs for every view of an app; only the content below the tabs changes. */
export default async function AppLayout({ children, params }: LayoutProps<"/applications/[code]">) {
  const { code } = await params;
  const [detail, today, v, admin] = await Promise.all([getAppDetail(code), getToday(), getVocab(), isAdmin()]);
  if (!detail) notFound();
  const { app, integrations, notes, documents, links, signals, pulseAlert } = detail;

  const current = app.stack.filter((s) => s.status === "current");
  const hosting = current.filter((s) => s.category === "hosting").map((s) => s.name);
  const sup = appSupport(app, today);
  const named = new Set(app.people.filter((p) => !p.open).map((p) => p.personId)).size;
  // Health appears once any tool has something to say about this app, or it has a score to explain.
  const hasHealth = links.some((l) => l.status === "linked") || signals.size > 0 || app.rating.score !== null;

  const tabs: AppTab[] = [
    { sub: "", label: "Overview" },
    { sub: "/technology", label: v.technology, dot: sup.band === "ended" },
    { sub: "/people", label: v.people, count: named },
    { sub: "/integrations", label: v.integrations, count: integrations.length },
    { sub: "/notes", label: "Documents & history", count: notes.length + documents.length },
    ...(hasHealth ? [{ sub: "/pulse", label: "Health", dot: pulseAlert }] : []),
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
          <h1 className="text-[26px] leading-tight sm:text-[30px] font-semibold tracking-tight">{app.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="chip"><span className="dot" style={{ background: app.area.color }} />{app.area.name}</span>
            <span className="chip">{app.tier ? `Tier ${app.tier}` : "Tier not set"}</span>
            {hosting.map((h) => <span key={h} className="chip">{h}</span>)}
            <span className="chip capitalize">{app.lifecycle}</span>
          </div>
        </div>
        <div className="flex flex-none items-center gap-4">
          {admin && <AppEditButton base={appHref(app.code)} appId={app.id} labels={{ people: lower(v.people), technology: lower(v.technology) }} />}
          {app.rating.score !== null ? (
            <Link href={appHref(app.code, "/pulse")} className="flex items-center gap-3" title="Health score: see what it is made of">
              <ScoreRing score={app.rating.score} band={app.rating.band} size={56} />
              <span className="text-[12.5px] leading-tight text-mute">Health<br />score</span>
            </Link>
          ) : current.length > 0 ? (
            <div className="flex flex-col items-end gap-1">
              <Link href={appHref(app.code, "/technology")} className={`${SUPPORT_BAND[sup.band].chip} px-3 py-1 text-[13px]`}>
                {SUPPORT_BAND[sup.band].label}
              </Link>
              <span className="text-[12px] text-faint">Health score appears once assessed</span>
            </div>
          ) : null}
        </div>
      </header>

      <AppTabs base={appHref(app.code)} tabs={tabs} />
      {children}
    </div>
  );
}
