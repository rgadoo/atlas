import Link from "next/link";
import { Suspense } from "react";
import { getShell, getToday } from "@/lib/data";
import { ago } from "@/lib/format";
import { NavItems, NavLinks } from "./nav-links";
import { SearchBox } from "./search-box";
import { ThemeToggle } from "./theme-toggle";

async function SideData() {
  const s = await getShell();
  return (
    <>
      <NavLinks counts={{ apps: s.apps, openPositions: s.openPositions, liveSources: s.liveSources }} />
      <div className="lbl mt-7 mb-2 px-2.5">Business areas</div>
      <div className="flex flex-col gap-0.5">
        {s.areas.map((a) => (
          <Link key={a.code} href={`/applications?area=${encodeURIComponent(a.code)}`} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] text-mute hover:bg-raise hover:text-ink">
            <span className="dot" style={{ background: a.color }} />
            {a.name}
            <span className="ml-auto font-mono text-[11px] text-faint">{a.count}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

async function SampleNotice() {
  const s = await getShell();
  return s.isSample ? <div className="mt-auto px-2.5 text-[11.5px] text-faint">Sample data · not real records</div> : null;
}

async function SyncStatus() {
  const [s, now] = await Promise.all([getShell(), getToday()]);
  if (!s.githubSyncedAt) return <span className="text-[13px] text-faint">GitHub not connected</span>;
  return (
    <span className="flex items-center gap-2 text-[13px] text-mute">
      <span className="dot bg-active" /> GitHub synced {ago(s.githubSyncedAt, now)}
    </span>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-[232px] flex-none flex-col border-r border-line px-3 py-5">
        <Link href="/" className="mb-6 flex items-center gap-2.5 px-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent">
            <span className="size-3 rounded-full border-[2.5px] border-bg" />
          </span>
          <span>
            <span className="block text-[15px] leading-tight font-semibold">Atlas</span>
            <span className="block text-[11.5px] text-mute">App portfolio</span>
          </span>
        </Link>
        <Suspense fallback={<NavItems counts={{ apps: null, openPositions: null, liveSources: null }} path="" />}>
          <SideData />
        </Suspense>
        <Suspense fallback={null}>
          <SampleNotice />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1 px-8 py-5">
        <div className="mb-6 flex items-center gap-4">
          <SearchBox />
          <div className="ml-auto flex items-center gap-4">
            <Suspense fallback={null}>
              <SyncStatus />
            </Suspense>
            <ThemeToggle />
          </div>
        </div>
        <main>{children}</main>
      </div>
    </div>
  );
}
