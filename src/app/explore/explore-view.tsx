"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export interface ExploreApp {
  code: string;
  name: string;
  tier: number | null;
  score: number | null;
  band: "good" | "watch" | "critical" | "not_assessed";
  area: string;
  areaColor: string;
  team: string;
  runtime: string;
  host: string;
  flags: string[];
  factors: { label: string; value: number | null }[];
  activity: string;
  people: string[];
  search: string;
}

const COLOR = { good: "#4cc2ff", watch: "#ffb547", critical: "#ff6b5a", not_assessed: "#4a5160" };
const LABEL = { good: "Good", watch: "Watch", critical: "Critical", not_assessed: "Not assessed" };
const PIVOTS = [
  { key: "area", label: "Business area" },
  { key: "team", label: "Team" },
  { key: "runtime", label: "Technology" },
  { key: "host", label: "Hosting" },
] as const;
type Pivot = (typeof PIVOTS)[number]["key"];

const size = (tier: number | null) => (tier === 1 ? 46 : tier === 2 ? 36 : 28);

export function ExploreView({ apps, initialArea, initialQuery }: { apps: ExploreApp[]; initialArea: string | null; initialQuery: string }) {
  const [pivot, setPivot] = useState<Pivot>("area");
  const [query, setQuery] = useState(initialQuery);
  const [band, setBand] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(initialArea);
  const inScope = (a: ExploreApp) => !area || a.area === area;
  const [selected, setSelected] = useState<string | null>(
    apps.find((a) => inScope(a) && a.band === "critical")?.code ?? apps.find(inScope)?.code ?? null,
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter(
      (a) =>
        (!area || a.area === area) &&
        (!band || a.band === band) &&
        (!q || a.search.includes(q)),
    );
  }, [apps, query, band, area]);

  const groups = useMemo(() => {
    const m = new Map<string, ExploreApp[]>();
    for (const a of visible) {
      const k = a[pivot] || "None";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(a);
    }
    return [...m.entries()].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]));
  }, [visible, pivot]);

  // The focused app always comes from what is on screen: worst first if the old one was filtered out.
  const sel = visible.find((a) => a.code === selected) ?? visible.find((a) => a.band === "critical") ?? visible[0] ?? null;

  return (
    <div className="grid grid-cols-[1fr_340px] gap-5">
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex rounded-[10px] border border-line bg-panel p-1">
            {PIVOTS.map((p) => (
              <button key={p.key} type="button" aria-pressed={pivot === p.key} onClick={() => setPivot(p.key)} className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] ${pivot === p.key ? "bg-raise font-medium text-ink" : "text-mute hover:text-ink"}`}>
                {p.label}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by app, person or technology"
            aria-label="Filter by app, person or technology"
            type="search"
            className="w-[280px] rounded-[10px] border border-line bg-panel px-3 py-2 text-[13.5px] outline-none placeholder:text-faint focus:border-line-2"
          />
          <div className="ml-auto flex gap-1.5">
            {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((b) => (
              <button key={b} type="button" aria-pressed={band === b} onClick={() => setBand(band === b ? null : b)} className={`chip cursor-pointer ${band === b ? "!border-ink" : ""}`}>
                <span className="dot" style={{ background: COLOR[b] }} />
                {LABEL[b]}
              </button>
            ))}
          </div>
        </div>
        {area && (
          <button type="button" onClick={() => setArea(null)} className="chip chip-accent mb-3 cursor-pointer" aria-label={`Remove area filter ${area}`}>
            {area} ×
          </button>
        )}
        <p className="mb-4 text-[13px] text-mute">
          {visible.length === 1 ? "1 app" : `${visible.length} apps`} · bubble size = tier · colour = score. Click a bubble to focus it.
        </p>
        {visible.length === 0 && <p className="rounded-[14px] border border-dashed border-line-2 p-6 text-center text-[13.5px] text-mute">No apps match.</p>}
        <div className="grid grid-cols-2 gap-3">
          {groups.map(([name, list]) => (
            <section key={name} className="panel p-4">
              <div className="mb-3 flex items-baseline gap-2">
                {pivot === "area" && <span className="dot" style={{ background: list[0]!.areaColor }} />}
                <h3 className="text-[14.5px] font-semibold">{name}</h3>
                <span className="ml-auto font-mono text-[11.5px] text-faint">{list.length}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {list
                  .slice()
                  .sort((a, b) => (a.tier ?? 4) - (b.tier ?? 4))
                  .map((a) => {
                    const s = size(a.tier);
                    const on = a.code === sel?.code;
                    return (
                      <button
                        key={a.code}
                        type="button"
                        title={`${a.name} · ${a.score ?? "not assessed"}`}
                        aria-label={`${a.name}: ${LABEL[a.band]}${a.score !== null ? `, score ${a.score}` : ""}`}
                        aria-pressed={on}
                        onClick={() => setSelected(a.code)}
                        className="flex cursor-pointer items-center justify-center rounded-full font-mono text-[10px] font-semibold text-bg transition-transform hover:scale-110"
                        style={{
                          width: s,
                          height: s,
                          background: COLOR[a.band],
                          boxShadow: on ? `0 0 0 3px #0b0d10, 0 0 0 5px ${COLOR[a.band]}` : undefined,
                        }}
                      >
                        {s >= 36 ? a.code : ""}
                      </button>
                    );
                  })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <aside className="panel sticky top-5 self-start p-5">
        {sel ? (
          <>
            <div className="lbl mb-3">Focus</div>
            <div className="flex items-center gap-4">
              <div className="relative size-20 flex-none">
                <svg viewBox="0 0 80 80" className="-rotate-90">
                  <circle cx="40" cy="40" r="34" fill="none" stroke="#262b33" strokeWidth="7" />
                  <circle cx="40" cy="40" r="34" fill="none" stroke={COLOR[sel.band]} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${((sel.score ?? 0) / 100) * 213.6} 213.6`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-[22px] font-semibold">{sel.score ?? "–"}</span>
              </div>
              <div>
                <div className="font-mono text-[12px] text-faint">{sel.code}</div>
                <div className="text-[18px] leading-tight font-semibold">{sel.name}</div>
                <div className="text-[13px]" style={{ color: COLOR[sel.band] }}>{LABEL[sel.band]}{sel.tier ? ` · Tier ${sel.tier}` : ""}</div>
              </div>
            </div>
            <div className="mt-4 text-[13px] text-mute">{sel.area} · {sel.team || "No team"} · {sel.runtime} · {sel.host}</div>
            <div className="mt-4">
              {sel.factors.map((f) => (
                <div key={f.label} className="flex items-center gap-3 py-[3px] text-[12.5px]">
                  <span className="w-24 text-ink-2">{f.label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                    {f.value !== null && <div className="h-full" style={{ width: `${f.value}%`, background: f.value >= 70 ? COLOR.good : f.value >= 50 ? COLOR.watch : COLOR.critical }} />}
                  </div>
                  <span className="w-6 text-right font-mono">{f.value === null ? "–" : Math.round(f.value)}</span>
                </div>
              ))}
            </div>
            {sel.flags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {sel.flags.map((f, i) => (
                  <span key={`${i}-${f}`} className="chip chip-warn">{f}</span>
                ))}
              </div>
            )}
            <Link href={`/applications/${encodeURIComponent(sel.code)}`} className="btn btn-pri mt-5 w-full justify-center">
              Open full profile →
            </Link>
          </>
        ) : (
          <p className="text-[13.5px] text-mute">Click an app to see its details.</p>
        )}
      </aside>
    </div>
  );
}
