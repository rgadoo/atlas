"use client";

import Link from "next/link";
import { useMemo, useState, useRef } from "react";
import { AppTable, tableColumns } from "@/components/app-table";
import { SUPPORT_BAND, byAttention, type AppRow } from "@/lib/rows";
import { tierText } from "@/lib/contacts";
import { roleLabel, type Vocab } from "@/lib/vocab";

export interface ExploreApp {
  row: AppRow;
  team: string;
  runtime: string;
  host: string;
  flags: { label: string; tone: "risk" | "warn" | "info" }[];
  factors: { label: string; value: number | null }[];
  /** Facts Atlas has not recorded yet, e.g. "architect", "developers", "repository". */
  missing: string[];
  search: string;
}

type Mode = "support" | "tier" | "lifecycle" | "score";
/** `bright`: a light fill that needs dark text in both themes (status fills switch to white text in light). */
type Swatch = { key: string; label: string; color: string | null; bright?: boolean };

const SCORE: Swatch[] = [
  { key: "good", label: "Good", color: "var(--color-good)" },
  { key: "watch", label: "Watch", color: "var(--color-watch)" },
  { key: "critical", label: "At risk", color: "var(--color-critical)" },
  { key: "not_assessed", label: "Not assessed", color: null },
];
const SUPPORT: Swatch[] = (["ended", "soon", "ok", "unknown"] as const).map((k) => ({
  key: k,
  label: SUPPORT_BAND[k].label,
  color: k === "ended" ? "var(--color-critical)" : k === "soon" ? "var(--color-watch)" : k === "ok" ? "var(--color-good)" : null,
}));
const TIER: Swatch[] = [
  { key: "1", label: "Most critical", color: "var(--color-accent)", bright: true },
  { key: "2", label: "Importance 2", color: "#4cc2ff", bright: true },
  { key: "3", label: "Importance 3", color: "#a78bfa", bright: true },
  { key: "4", label: "Importance 4–5", color: "#8a919e", bright: true },
  { key: "none", label: "No tier", color: null },
];
const LIFECYCLE: Swatch[] = [
  { key: "active", label: "Active", color: "#4ade80", bright: true },
  { key: "maintenance", label: "Maintenance", color: "#4cc2ff", bright: true },
  { key: "planned", label: "Planned", color: "#a78bfa", bright: true },
  { key: "retiring", label: "Retiring", color: "#ffb547", bright: true },
  { key: "retired", label: "Retired", color: null },
];
const SWATCHES: Record<Mode, Swatch[]> = { support: SUPPORT, tier: TIER, lifecycle: LIFECYCLE, score: SCORE };
const MODE_LABEL: Record<Mode, string> = { support: "Software", tier: "Importance", lifecycle: "Lifecycle", score: "Health score" };

function swatchKey(mode: Mode, r: AppRow): string {
  if (mode === "support") return r.support;
  if (mode === "score") return r.band;
  if (mode === "lifecycle") return r.lifecycle;
  return r.tier === null ? "none" : r.tier >= 4 ? "4" : String(r.tier);
}

const PIVOTS = [
  { key: "area", label: "Business area" },
  { key: "team", label: "Team" },
  { key: "runtime", label: "Technology" },
  { key: "host", label: "Hosting" },
] as const;
type Pivot = (typeof PIVOTS)[number]["key"];
const groupOf = (a: ExploreApp, p: Pivot) => (p === "area" ? a.row.area.name : a[p]) || (p === "team" ? "No team" : "Not recorded");

export function ExploreView({ apps, initialArea, initialQuery, scoreReady, hasTeams, vocab }: { apps: ExploreApp[]; initialArea: string | null; initialQuery: string; scoreReady: boolean; hasTeams: boolean; vocab: Vocab }) {
  const pivotLabel = (key: Pivot, label: string) => (key === "area" ? vocab.businessArea : key === "runtime" ? vocab.technology : label);
  const [pivot, setPivot] = useState<Pivot>("area");
  const [mode, setMode] = useState<Mode>("tier");
  const [list, setList] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [only, setOnly] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(initialArea);
  const [selected, setSelected] = useState<string | null>(null);
  const details = useRef<HTMLElement>(null);

  const swatches = SWATCHES[mode];
  const swatchOf = (r: AppRow) => swatches.find((s) => s.key === swatchKey(mode, r));

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((a) => (!area || a.row.area.name === area) && (!only || swatchKey(mode, a.row) === only) && (!q || a.search.includes(q)));
  }, [apps, query, only, area, mode]);

  const groups = useMemo(() => {
    const m = new Map<string, ExploreApp[]>();
    for (const a of visible) {
      const k = groupOf(a, pivot);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(a);
    }
    return [...m.entries()].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]));
  }, [visible, pivot]);

  const cols = useMemo(() => tableColumns(visible.map((a) => a.row)), [visible]);

  // The focused app always comes from what is on screen: the most urgent one if nothing is picked.
  const sel = visible.find((a) => a.row.code === selected) ?? [...visible].sort((x, y) => byAttention(x.row, y.row))[0] ?? null;

  const pick = (m: Mode) => {
    setMode(m);
    setOnly(null);
  };
  const seg = (on: boolean) => `cursor-pointer rounded-lg px-3 py-1.5 text-[13px] ${on ? "bg-raise font-medium text-ink" : "text-mute hover:text-ink"}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-[10px] border border-line bg-panel p-1" role="group" aria-label="Group by">
          {PIVOTS.filter((p) => p.key !== "team" || hasTeams).map((p) => (
            <button key={p.key} type="button" aria-pressed={pivot === p.key} onClick={() => setPivot(p.key)} className={seg(pivot === p.key)}>
              {pivotLabel(p.key, p.label)}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by app, person or technology"
          aria-label="Filter by app, person or technology"
          type="search"
          className="w-[260px] rounded-[10px] border border-line bg-panel px-3 py-2 text-[13.5px] outline-none placeholder:text-faint focus:border-line-2"
        />
        <div className="ml-auto flex rounded-[10px] border border-line bg-panel p-1" role="group" aria-label="View">
          <button type="button" aria-pressed={!list} onClick={() => setList(false)} className={seg(!list)}>Board</button>
          <button type="button" aria-pressed={list} onClick={() => setList(true)} className={seg(list)}>List</button>
        </div>
      </div>

      {/* Shown in both views: in List the swatches still filter, so their control must stay visible. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="lbl mr-1">{list ? "Show" : "Color"}</span>
        <div className="flex rounded-[10px] border border-line bg-panel p-1" role="group" aria-label="Color by">
          {(["support", "tier", "lifecycle", "score"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={m === "score" && !scoreReady}
              title={m === "score" && !scoreReady ? "Appears once three or more apps are assessed" : undefined}
              onClick={() => pick(m)}
              className={`${seg(mode === m)} disabled:cursor-not-allowed disabled:text-disabled`}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        <div className="ml-2 flex flex-wrap gap-1.5">
          {swatches.map((s) => (
            <button key={s.key} type="button" aria-pressed={only === s.key} onClick={() => setOnly(only === s.key ? null : s.key)} className={`chip cursor-pointer ${only === s.key ? "!border-ink" : ""}`}>
              <span className="dot" style={s.color ? { background: s.color } : { border: "1px dashed var(--color-faint)" }} />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[13px] text-mute">
        {area && (
          <button type="button" onClick={() => setArea(null)} className="chip chip-accent cursor-pointer" aria-label={`Remove area filter ${area}`}>
            {area} ×
          </button>
        )}
        <span>
          {visible.length === 1 ? "1 app" : `${visible.length} apps`}
          {!list && <> · colored by {MODE_LABEL[mode].toLowerCase()} · ringed = most critical. Click a bubble to focus it.</>}
        </span>
      </div>

      {visible.length === 0 && <p className="rounded-[14px] border border-dashed border-line-2 p-6 text-center text-[13.5px] text-mute">No apps match.</p>}

      {list ? (
        <div className="flex flex-col gap-6">
          {groups.map(([name, inGroup]) => (
            <section key={name}>
              <h3 className="mb-2.5 flex items-baseline gap-2 text-[15px] font-semibold">
                {pivot === "area" && <span className="dot" style={{ background: inGroup[0]!.row.area.color }} />}
                {name}
                <span className="text-[13px] font-normal text-faint">· {inGroup.length}</span>
              </h3>
              <AppTable rows={inGroup.map((a) => a.row).sort(byAttention)} showArea={pivot !== "area"} cols={cols} vocab={vocab} />
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <div className="grid min-w-0 flex-[999_1_560px] grid-cols-1 gap-3 md:grid-cols-2">
            {groups.map(([name, inGroup]) => (
              <section key={name} className="panel p-4">
                <div className="mb-3 flex items-baseline gap-2">
                  {pivot === "area" && <span className="dot" style={{ background: inGroup[0]!.row.area.color }} />}
                  <h3 className="text-[14.5px] font-semibold">{name}</h3>
                  <span className="ml-auto font-mono text-[11.5px] text-faint">{inGroup.length}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {inGroup
                    .slice()
                    .sort((a, b) => (a.row.tier ?? 9) - (b.row.tier ?? 9) || a.row.name.localeCompare(b.row.name))
                    .map((a) => {
                      const sw = swatchOf(a.row);
                      const color = sw?.color ?? null;
                      const on = a.row.code === sel?.row.code;
                      const ring = on ? "0 0 0 3px var(--color-bg), 0 0 0 5px var(--color-accent-ink)" : a.row.tier === 1 ? "0 0 0 2px var(--color-bg), 0 0 0 3px var(--color-ink)" : undefined;
                      const label = sw?.label ?? "";
                      return (
                        <button
                          key={a.row.code}
                          type="button"
                          title={`${a.row.name} · ${label}`}
                          aria-label={`${a.row.name}: ${label}${a.row.tier ? `, ${tierText(a.row.tier)}` : ""}`}
                          aria-pressed={on}
                          onClick={() => {
                            setSelected(a.row.code);
                            // On a small window the details sit below the bubbles.
                            const box = details.current?.getBoundingClientRect();
                            if (box && box.top > window.innerHeight - 160) details.current!.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          className={`flex size-11 cursor-pointer items-center justify-center overflow-hidden rounded-full font-mono ${a.row.code.length > 5 ? "text-[8.5px] tracking-tight" : "text-[10px]"} font-semibold transition-transform hover:scale-110 ${color ? (sw?.bright ? "text-on-bright" : "text-on-fill") : "border border-dashed border-na bg-chip text-ink-2"}`}
                          style={{ background: color ?? undefined, boxShadow: ring }}
                        >
                          {bubbleCode(a.row.code)}
                        </button>
                      );
                    })}
                </div>
              </section>
            ))}
          </div>

          <aside ref={details} aria-live="polite" className="panel scroll-mt-4 sticky top-5 min-w-0 flex-[1_1_300px] self-start p-5 xl:max-w-[360px]">
            {sel ? <Focus vocab={vocab} app={sel} /> : <p className="text-[13.5px] text-mute">Click an app to see its details.</p>}
          </aside>
        </div>
      )}
    </div>
  );
}

/** Codes up to 7 characters fit a bubble in a smaller font; longer ones are cut and marked. */
const bubbleCode = (code: string) => (code.length <= 7 ? code : `${code.slice(0, 6)}…`);

function Focus({ app, vocab }: { app: ExploreApp; vocab: Vocab }) {
  const r = app.row;
  // The support chip already names the worst part of the stack; don't repeat it as a flag.
  const flags = app.flags.filter((f) => f.tone !== "info" && !(r.supportDetail && f.label.startsWith(r.supportDetail)));
  const sup = SUPPORT_BAND[r.support];
  const facts: [string, string | null][] = [
    ["Area", r.area.name],
    [roleLabel(vocab, "support"), r.supporter],
    [roleLabel(vocab, "dev_manager"), r.manager],
    [roleLabel(vocab, "business_owner"), r.owner],
    ["Team", app.team || null],
    ["What it runs on", r.stack || null],
    ["Hosting", app.host || null],
  ];
  const scoreColor = r.band === "good" ? "var(--color-good)" : r.band === "watch" ? "var(--color-watch)" : r.band === "critical" ? "var(--color-critical)" : "var(--color-na)";
  return (
    <>
      <div className="lbl mb-3">Focus</div>
      <div className="flex items-center gap-4">
        {r.score !== null && (
          <div className="relative size-16 flex-none">
            <svg viewBox="0 0 80 80" className="-rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r="34" fill="none" stroke="var(--color-track)" strokeWidth="7" />
              <circle cx="40" cy="40" r="34" fill="none" stroke={scoreColor} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(r.score / 100) * 213.6} 213.6`} />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[18px] font-semibold">{r.score}</span>
          </div>
        )}
        <div className="min-w-0">
          <div className="font-mono text-[12px] text-faint">{r.code}{r.tier ? ` · ${tierText(r.tier)}` : ""}</div>
          <div className="text-[19px] leading-tight font-semibold">{r.name}</div>
          <span className={`${sup.chip} mt-1.5`} title={r.supportDetail ?? undefined}>{r.supportDetail && r.support !== "ok" ? `${sup.label}: ${r.supportDetail}` : sup.label}</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-[104px_1fr] gap-y-2 text-[13px]">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-faint">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
      </dl>

      {r.score !== null && (
        <div className="mt-4">
          {app.factors
            .filter((f) => f.value !== null)
            .map((f) => (
              <div key={f.label} className="flex items-center gap-3 py-[3px] text-[12.5px]">
                <span className="w-24 text-ink-2">{f.label}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full" style={{ width: `${f.value}%`, background: f.value! >= 70 ? "var(--color-good)" : f.value! >= 50 ? "var(--color-watch)" : "var(--color-critical)" }} />
                </div>
                <span className="w-6 text-right font-mono">{Math.round(f.value!)}</span>
              </div>
            ))}
        </div>
      )}

      {flags.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {flags
            .slice(0, 4)
            .map((f, i) => (
              <span key={`${i}-${f.label}`} className={f.tone === "risk" ? "chip chip-risk" : "chip chip-warn"}>{f.label}</span>
            ))}
        </div>
      )}

      {app.missing.length > 0 && <p className="mt-4 border-t border-line pt-3 text-[12.5px] leading-relaxed text-faint">Not recorded yet: {app.missing.join(", ")}.</p>}

      <Link href={`/applications/${encodeURIComponent(r.code)}`} className="btn btn-pri mt-5 w-full justify-center">
        Open full profile →
      </Link>
    </>
  );
}
