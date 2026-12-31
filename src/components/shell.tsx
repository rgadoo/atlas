import Link from "next/link";
import { Suspense } from "react";
import { isAdmin } from "@/lib/admin";
import { getShell, getVocab } from "@/lib/data";
import { EditSwitch } from "./edit-switch";
import { Frame } from "./frame";
import { NavItems, NavLinks } from "./nav-links";
import { LeaveGuard } from "./leave-guard";
import { Notice } from "./notice";
import { RowLinks } from "./row-links";
import { SearchBox } from "./search-box";
import { ThemeToggle } from "./theme-toggle";
import { DEFAULT_VOCAB, navLabels } from "@/lib/vocab";

async function SideData() {
  const [s, v] = await Promise.all([getShell(), getVocab()]);
  return (
    <>
      <NavLinks counts={{ apps: s.apps, openPositions: s.openPositions }} labels={navLabels(v)} />
      <div className="lbl mt-7 mb-2 px-2.5">{v.businessAreas}</div>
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

async function Brand() {
  const v = await getVocab();
  return (
    <>
      <span className="block truncate text-[15px] leading-tight font-semibold">{v.siteName}</span>
      <span className="block truncate text-[11.5px] text-mute">{v.tagline}</span>
    </>
  );
}

async function SampleNotice() {
  const s = await getShell();
  return s.isSample ? <div className="mt-auto px-2.5 pt-6 text-[11.5px] text-faint">Sample data · not real records</div> : null;
}

async function Editing() {
  return <EditSwitch on={await isAdmin()} />;
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Frame
        side={
          <>
            <Link href="/" className="mb-6 flex flex-none items-center gap-2.5 px-2">
              <span className="flex size-7 flex-none items-center justify-center rounded-lg bg-accent">
                <span className="size-3 rounded-full border-[2.5px] border-bg" />
              </span>
              <span className="min-w-0">
                <Suspense fallback={<span className="block h-[34px]" />}>
                  <Brand />
                </Suspense>
              </span>
            </Link>
            <Suspense fallback={<NavItems counts={{ apps: null, openPositions: null }} labels={navLabels(DEFAULT_VOCAB)} path="" />}>
              <SideData />
            </Suspense>
            <Suspense fallback={null}>
              <SampleNotice />
            </Suspense>
          </>
        }
        top={
          <>
            <SearchBox />
            <div className="ml-auto flex items-center gap-3">
              <Suspense fallback={null}>
                <Editing />
              </Suspense>
              <ThemeToggle />
            </div>
          </>
        }
      >
        {children}
      </Frame>
      <Suspense fallback={null}>
        <Notice />
      </Suspense>
      <Suspense fallback={null}>
        <LeaveGuard />
        <RowLinks />
      </Suspense>
    </>
  );
}
