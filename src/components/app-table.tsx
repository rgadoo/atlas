import Link from "next/link";
import { SUPPORT_BAND, type AppRow } from "@/lib/rows";

const BAND_COLOR = { good: "var(--color-good)", watch: "var(--color-watch)", critical: "var(--color-critical)", not_assessed: "var(--color-na)" } as const;

/**
 * The list view of apps, used by Pulse, Explore and Applications.
 * Columns follow the data: Score, Developers and Repo appear only once some app has them.
 */
export function AppTable({ rows, showArea = true }: { rows: AppRow[]; showArea?: boolean }) {
  const score = rows.some((r) => r.score !== null);
  const devs = rows.some((r) => r.developers > 0);
  const repo = rows.some((r) => r.repo);
  const owner = rows.some((r) => r.owner);
  const manager = rows.some((r) => r.manager);
  return (
    <div className="overflow-x-auto rounded-[14px] border border-line bg-panel">
      <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13.5px]">
        <thead>
          <tr className="text-left text-[11px] tracking-[0.06em] text-faint uppercase">
            <th scope="col" className="border-b border-line bg-panel-2 px-4 py-2.5 font-medium">App</th>
            {showArea && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Area</th>}
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Tier</th>
            {manager && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Dev manager</th>}
            {owner && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Business owner</th>}
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Stack</th>
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Support</th>
            {devs && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 text-right font-medium">Devs</th>}
            {repo && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Repo</th>}
            {score && <th scope="col" className="border-b border-line bg-panel-2 px-4 py-2.5 text-right font-medium">Score</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const href = `/applications/${encodeURIComponent(r.code)}`;
            const sup = SUPPORT_BAND[r.support];
            return (
              <tr key={r.code} className="group hover:bg-raise [&:last-child>*]:border-b-0">
                <th scope="row" className="border-b border-line px-4 py-2.5 text-left font-normal">
                  <Link href={href} className="flex items-center gap-3">
                    <span className="w-14 flex-none truncate font-mono text-[11.5px] text-[#9aa6ff]" title={r.code}>{r.code}</span>
                    <span className="font-medium text-ink group-hover:text-accent">{r.name}</span>
                  </Link>
                </th>
                {showArea && (
                  <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">
                    <span className="dot mr-2" style={{ background: r.area.color }} />
                    {r.area.name}
                  </td>
                )}
                <td className="border-b border-line px-3 py-2.5 text-ink-2">{r.tier ?? <span className="text-faint">–</span>}</td>
                {manager && <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.manager ?? <span className="text-faint">–</span>}</td>}
                {owner && <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.owner ?? <span className="text-faint">–</span>}</td>}
                <td className="max-w-[280px] border-b border-line px-3 py-2.5 text-ink-2">
                  <span className="line-clamp-2">{r.stack || <span className="text-faint">Not recorded</span>}</span>
                </td>
                <td className="border-b border-line px-3 py-2.5">
                  <span className={sup.chip} title={r.supportDetail ?? undefined}>{sup.label}</span>
                </td>
                {devs && <td className="border-b border-line px-3 py-2.5 text-right font-mono text-ink-2">{r.developers || <span className="text-faint">–</span>}</td>}
                {repo && <td className="border-b border-line px-3 py-2.5 text-ink-2">{r.repo ? "Linked" : <span className="text-faint">–</span>}</td>}
                {score && (
                  <td className="border-b border-line px-4 py-2.5 text-right font-mono">
                    {r.score === null ? <span className="text-faint">–</span> : <span style={{ color: BAND_COLOR[r.band] }}>{r.score}</span>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Board / List switch kept in the URL (?view=list), so a list view can be bookmarked or shared. */
export function ViewToggle({ list, boardHref, listHref, boardLabel = "Board" }: { list: boolean; boardHref: string; listHref: string; boardLabel?: string }) {
  const cls = (on: boolean) => `px-3.5 py-1.5 text-[13px] ${on ? "rounded-lg bg-raise font-medium text-ink" : "text-mute hover:text-ink"}`;
  return (
    <nav aria-label="View" className="flex rounded-[10px] border border-line bg-panel p-1">
      <Link href={boardHref} aria-current={!list ? "true" : undefined} className={cls(!list)} scroll={false}>{boardLabel}</Link>
      <Link href={listHref} aria-current={list ? "true" : undefined} className={cls(list)} scroll={false}>List</Link>
    </nav>
  );
}
