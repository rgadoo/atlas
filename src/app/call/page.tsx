import Link from "next/link";
import { coverOn, readDay, type Cover } from "@/lib/cover";
import { telHref, tierText } from "@/lib/contacts";
import { getCoverDays, getPortfolio, getToday, getVocab, getWorking } from "@/lib/data";
import { appHref, firstParam, plural, weekday } from "@/lib/format";
import type { PersonOnApp } from "@/lib/portfolio";
import { calendarDay } from "@/lib/scoring";
import { pageTitle } from "@/lib/title";
import { count, lower, roleLabel, type Vocab } from "@/lib/vocab";
import { PrintButton } from "@/components/print-button";
import { Empty } from "@/components/ui";
import { CopyButton, DayField, Picker } from "./picker";

export const generateMetadata = pageTitle("Who do I call?");
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** One line per application: who to call on a day, their number, and who to try next. */
export default async function CallPage({ searchParams }: PageProps<"/call">) {
  const sp = await searchParams;
  const [apps, now, v, days] = await Promise.all([getPortfolio(), getToday(), getVocab(), getCoverDays()]);
  const today = calendarDay(now);
  const day = readDay(firstParam(sp.day)) ?? today;
  const working = await getWorking(iso(day));
  const byCode = new Map(apps.map((a) => [a.code.toLowerCase(), a]));
  const picked = [...new Set((firstParam(sp.apps) ?? "").split(",").flatMap((c) => byCode.get(c.trim().toLowerCase()) ?? []))];
  const area = firstParam(sp.area)?.toUpperCase() ?? "";
  const areas = [...new Map(apps.map((a) => [a.area.code.toUpperCase(), a.area.name]))];
  const list = picked.length ? picked : apps.filter((a) => !area || a.area.code.toUpperCase() === area).sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9) || a.name.localeCompare(b.name));
  const rows = list.map((app) => ({ app, cover: coverOn(app.people, working) }));

  const keepApps = new URLSearchParams(picked.length ? { apps: picked.map((a) => a.code).join(",") } : area ? { area } : {}).toString();
  const keepDay = iso(day) === iso(today) ? "" : `day=${iso(day)}`;
  const to = (...parts: string[]) => { const q = parts.filter(Boolean).join("&"); return q ? `/call?${q}` : "/call"; };
  const people = new Map<string, number>();
  for (const { cover } of rows) if (cover.first && cover.state !== "nobody") people.set(cover.first.name, (people.get(cover.first.name) ?? 0) + 1);
  const stuck = rows.filter((r) => r.cover.state === "nobody" || r.cover.state === "empty").length;
  const when = iso(day) === iso(today) ? `today, ${weekday(day)}` : weekday(day);
  const chips = [...new Map([today, ...days].map((d) => [iso(d), d])).values()].slice(0, 9);
  const text = [`Who to call, ${weekday(day)}${working.size ? "" : " (usual contacts, no holiday sheet loaded for this day)"}`, ...rows.map(({ app, cover }) => `${app.name}: ${cover.first ? line(cover.first) : "nobody named"}${cover.state === "nobody" ? " (not working)" : cover.state === "unsure" ? " (not on the holiday sheet)" : ""}${cover.next ? `; then ${line(cover.next)}${cover.check ? " (not on the holiday sheet)" : ""}` : ""}`)].join("\n");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-[1_1_300px]">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Who do I call?</h1>
          <p className="mt-1 text-[15px] text-mute">For {when}. {picked.length ? count(picked.length, v.application, v.applications) : `Every ${lower(v.application)}${area ? ` in ${areas.find(([c]) => c === area)?.[1] ?? area}` : ""}, the most critical first`}.</p>
        </div>
        <CopyButton text={text} />
        <PrintButton />
      </div>

      <div className="flex flex-col gap-3 print:hidden">
        <Picker key={keepApps} apps={apps.map((a) => ({ code: a.code, name: a.name }))} picked={picked.map((a) => a.code)} keep={[keepDay, picked.length || !area ? "" : `area=${encodeURIComponent(area)}`].filter(Boolean).join("&")} word={lower(v.applications)} />
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          {chips.map((d) => (
            <Link key={iso(d)} scroll={false} href={to(keepApps, iso(d) === iso(today) ? "" : `day=${iso(d)}`)} aria-current={iso(d) === iso(day) ? "true" : undefined} className={`rounded-[8px] border px-3 py-1.5 ${iso(d) === iso(day) ? "border-accent-line bg-accent-bg font-medium text-accent-ink" : "border-line text-mute hover:text-ink"}`}>
              {iso(d) === iso(today) ? "Today" : weekday(d)}
            </Link>
          ))}
          <DayField value={iso(day)} keep={keepApps} />
          {!picked.length && areas.length > 1 && (
            <details className="relative" key={area}>
              <summary className="btn cursor-pointer px-3 py-1.5">{area ? areas.find(([c]) => c === area)?.[1] ?? area : `Every ${lower(v.businessArea)}`}</summary>
              <div className="absolute z-20 mt-1.5 flex w-[260px] flex-col rounded-[12px] border border-line-2 bg-panel p-1.5 shadow-xl">
                {[["", `Every ${lower(v.businessArea)}`] as const, ...areas].map(([c, name]) => (
                  <Link key={c} scroll={false} href={to(c ? `area=${encodeURIComponent(c)}` : "", keepDay)} className="rounded-lg px-3 py-2 hover:bg-raise">{name}</Link>
                ))}
              </div>
            </details>
          )}
          {picked.length > 0 && <Link href={to(keepDay)} className="link px-1">Clear</Link>}
        </div>
      </div>

      <p className={`rounded-[10px] px-4 py-3 text-[14.5px] ${working.size ? "bg-well" : "border border-dashed border-line-2 text-mute"}`}>
        {working.size ? (
          <>{people.size > 0 && <><b className="font-semibold">{plural(people.size, "person", "people")} to call</b> for {count(rows.length, v.application, v.applications)}. </>}{stuck > 0 ? <span className="text-watch">{stuck === 1 ? "1 has" : `${stuck} have`} nobody working.</span> : "People marked as not working are skipped."}</>
        ) : (
          <>No holiday sheet covers {weekday(day)}, so these are the usual contacts. <Link href="/import" className="link print:hidden">Load the sheet →</Link></>
        )}
      </p>

      {rows.length === 0 ? (
        <Empty>No {lower(v.applications)} here.</Empty>
      ) : (
        <div className="panel overflow-hidden print:border-0">
          <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)] gap-x-6 border-b border-line px-5 py-2.5 text-[13px] text-mute sm:grid print:grid" aria-hidden="true">
            <span>{v.application}</span><span>Call first</span><span>Then try</span>
          </div>
          <ul>
            {rows.map(({ app, cover }) => (
              <li key={app.code} className="grid grid-cols-1 gap-x-6 gap-y-2 border-b border-line px-5 py-3 last:border-0 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)] print:grid-cols-[1.1fr_1.2fr_1fr] print:break-inside-avoid print:py-1.5">
                <div>
                  <Link href={appHref(app.code)} className="text-[15.5px] font-semibold hover:text-accent-ink">{app.name}</Link>
                  <div className="text-[13px] text-mute">{tierText(app.tier)}</div>
                </div>
                <First cover={cover} v={v} href={appHref(app.code)} />
                {cover.next ? (
                  <div className="text-[14.5px]"><span className="mr-1.5 text-[13px] text-mute sm:hidden print:hidden">Then</span><Who p={cover.next} v={v} />{cover.check && <div className="text-[13px] text-mute">Not on the holiday sheet, so check first</div>}</div>
                ) : cover.first ? <span className="text-[14px] text-faint">Nobody else</span> : <span />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const line = (p: PersonOnApp) => `${p.name}, ${p.phone ?? p.email ?? "no number"}`;

function First({ cover, v, href }: { cover: Cover<PersonOnApp>; v: Vocab; href: string }) {
  if (!cover.first) return <div className="text-[14.5px] text-watch">Nobody is named. <Link href={href} className="link print:hidden">Add someone →</Link></div>;
  return (
    <div className="text-[15px]">
      {cover.state === "nobody" && <div className="text-[13.5px] text-watch">Everyone named is off. Usually:</div>}
      <Who p={cover.first} v={v} strong />
      {cover.state === "unsure" && <div className="text-[13px] text-mute">Not on the holiday sheet, so check first</div>}
    </div>
  );
}

function Who({ p, v, strong }: { p: PersonOnApp; v: Vocab; strong?: boolean }) {
  return (
    <>
      <Link href={`/people/${p.personId}`} className={`${strong ? "font-semibold" : "font-medium"} hover:text-accent-ink`}>{p.name}</Link>
      <span className="ml-1.5 text-[13px] text-mute">{lower(roleLabel(v, p.role))}</span>
      <div>
        {p.phone ? <a href={telHref(p.phone)} className="link whitespace-nowrap">{p.phone}</a> : p.email ? <a href={`mailto:${p.email}`} className="link break-all">{p.email}</a> : <span className="text-[13.5px] text-mute">no phone recorded</span>}
      </div>
    </>
  );
}
