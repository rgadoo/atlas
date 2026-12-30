import type { ReactNode } from "react";
import type { Band } from "@/lib/scoring";
import { BAND, avatarColor, repoUrl } from "@/lib/format";
import type { Flag } from "@/lib/scoring";

export function ScoreRing({ score, band, size = 40, label = false }: { score: number | null; band: Band; size?: number; label?: boolean }) {
  const stroke = size >= 80 ? 7 : 3.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.min(1, Math.max(0, score / 100));
  const color = BAND[band].color;
  return (
    <div className="relative flex-none" style={{ width: size, height: size }} title={`Score ${score ?? "not assessed"}`} role="img" aria-label={score === null ? "Not assessed" : `Score ${score} of 100, ${BAND[band].label}`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={size >= 80 ? "text-[28px] leading-none font-semibold" : "text-xs font-semibold"}>{score ?? "–"}</span>
        {label && <span className="mt-1 text-[10px] font-medium tracking-wider uppercase" style={{ color }}>{BAND[band].label}</span>}
      </div>
    </div>
  );
}

export function Avatar({ name, initials, open = false, size = 26 }: { name: string; initials: string; open?: boolean; size?: number }) {
  if (open)
    return (
      <span title={name} className="inline-flex flex-none items-center justify-center rounded-full border border-dashed border-watch text-[11px] text-watch" style={{ width: size, height: size }}>
        +
      </span>
    );
  return (
    <span
      title={name}
      className="inline-flex flex-none items-center justify-center rounded-full text-[10.5px] font-semibold text-on-bright"
      style={{ width: size, height: size, background: avatarColor(name) }}
    >
      {initials}
    </span>
  );
}

export function AvatarStack({ people }: { people: { key?: string; name: string; initials: string }[] }) {
  return (
    <div className="flex pl-1.5">
      {people.slice(0, 4).map((p, i) => (
        <span key={p.key ?? `${i}-${p.name}`} className="-ml-1.5 rounded-full border-2 border-panel">
          <Avatar name={p.name} initials={p.initials} />
        </span>
      ))}
    </div>
  );
}

export function Sparkline({ values, width = 84, height = 22, color = "var(--color-active)" }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (values.length < 2) return <svg width={width} height={height}><line x1="0" x2={width} y1={height - 2} y2={height - 2} stroke="var(--color-na)" /></svg>;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - (v / max) * (height - 4)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="max-w-full">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function FlagChip({ flag }: { flag: Flag }) {
  const cls = flag.tone === "risk" ? "chip chip-risk" : flag.tone === "warn" ? "chip chip-warn" : "chip";
  return <span className={cls}>{flag.label}</span>;
}

export function Panel({ title, sub, action, children, className = "" }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex items-baseline gap-3">
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
          {sub && <span className="text-[13px] text-mute">{sub}</span>}
          {action && <div className="ml-auto text-[13px]">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ eyebrow, title, sub, right }: { eyebrow: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-4">
      <div className="min-w-0 flex-[1_1_320px]">
        <div className="lbl mb-2">{eyebrow}</div>
        <h1 className="text-[28px] leading-tight sm:text-[34px] font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-[15px] text-mute">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap gap-2">{right}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "risk" | "warn" }) {
  const color = tone === "risk" ? "text-critical" : tone === "warn" ? "text-watch" : "text-ink";
  return (
    <div className="panel p-4">
      <div className="lbl">{label}</div>
      <div className={`mt-2 text-[32px] leading-none font-semibold ${color}`}>{value}</div>
      {sub && <div className="mt-2 text-[13px] leading-snug text-mute">{sub}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[10px] border border-dashed border-line-2 p-4 text-[13px] text-mute">{children}</div>;
}

/** A repository name that links to GitHub when its full address is known. */
export function RepoLink({ name }: { name: string }) {
  const url = repoUrl(name);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="link font-mono text-[13px]">
      {name} ↗
    </a>
  ) : (
    <span className="font-mono text-[13px] text-ink-2">{name}</span>
  );
}
