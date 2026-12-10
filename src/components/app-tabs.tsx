import Link from "next/link";

export function AppTabs({ code, active, noteCount, alert }: { code: string; active: "overview" | "pulse" | "history"; noteCount: number; alert: boolean }) {
  const tabs = [
    { key: "overview", label: "Overview", href: `/applications/${encodeURIComponent(code)}` },
    { key: "pulse", label: "Pulse 360", href: `/applications/${encodeURIComponent(code)}/pulse`, dot: alert },
    { key: "stack", label: "Stack", href: `/applications/${encodeURIComponent(code)}#stack` },
    { key: "people", label: "People", href: `/applications/${encodeURIComponent(code)}#people` },
    { key: "integrations", label: "Integrations", href: `/applications/${encodeURIComponent(code)}#integrations` },
    { key: "notes", label: "Notes", href: `/applications/${encodeURIComponent(code)}#notes`, count: noteCount },
    { key: "history", label: "History", href: `/applications/${encodeURIComponent(code)}/history` },
  ];
  return (
    <nav className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[14.5px] ${t.key === active ? "border-accent font-semibold text-ink" : "border-transparent text-mute hover:text-ink"}`}
        >
          {t.label}
          {t.dot && <span className="dot bg-critical" />}
          {t.count ? <span className="text-[12px] text-accent">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
