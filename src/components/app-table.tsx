import Link from "next/link";
import { SUPPORT_BAND, type AppRow } from "@/lib/rows";
import { tierText } from "@/lib/contacts";
import { DEFAULT_VOCAB, roleLabel, type Vocab } from "@/lib/vocab";

const BAND_COLOR = { good: "var(--color-good)", watch: "var(--color-watch)", critical: "var(--color-critical)", not_assessed: "var(--color-na)" } as const;

export interface TableColumns {
  score: boolean;
  devs: boolean;
  support: boolean;
  owner: boolean;
  manager: boolean;
}

/** Optional columns follow the data: each appears only once some app has it. */
export function tableColumns(rows: AppRow[]): TableColumns {
  return {
    score: rows.some((r) => r.score !== null),
    devs: rows.some((r) => r.developers > 0),
    support: rows.some((r) => r.supporter),
    owner: rows.some((r) => r.owner),
    manager: rows.some((r) => r.manager),
  };
}

/**
 * The list view of apps, used by Explore and Applications.
 * Pages showing one table per group pass `cols` worked out from all rows, so the tables line up.
 */
export function AppTable({ rows, showArea = true, cols, vocab = DEFAULT_VOCAB }: { rows: AppRow[]; showArea?: boolean; cols?: TableColumns; vocab?: Vocab }) {
  const { score, devs, support, owner, manager } = cols ?? tableColumns(rows);
  return (
    <div className="overflow-x-auto rounded-[14px] border border-line bg-panel">
      <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13.5px]">
        <thead>
          <tr className="text-left text-[11px] tracking-[0.06em] text-faint uppercase">
            <th scope="col" className="border-b border-line bg-panel-2 px-4 py-2.5 font-medium">{vocab.application}</th>
            {showArea && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">{vocab.businessArea}</th>}
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Importance</th>
            {support && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">{roleLabel(vocab, "support")}</th>}
            {manager && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">{roleLabel(vocab, "dev_manager")}</th>}
            {owner && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">{roleLabel(vocab, "business_owner")}</th>}
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">What it runs on</th>
            <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 font-medium">Software</th>
            {devs && <th scope="col" className="border-b border-line bg-panel-2 px-3 py-2.5 text-right font-medium">Developers</th>}
            {score && <th scope="col" className="border-b border-line bg-panel-2 px-4 py-2.5 text-right font-medium">Score</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const href = `/applications/${encodeURIComponent(r.code)}`;
            const sup = SUPPORT_BAND[r.support];
            return (
              <tr key={r.code} data-href={href} className="group cursor-pointer hover:bg-raise [&:last-child>*]:border-b-0">
                <th scope="row" className="border-b border-line px-4 py-2.5 text-left font-normal">
                  <Link href={href} className="flex items-center gap-3">
                    <span className="w-14 flex-none truncate font-mono text-[11.5px] text-code-ink" title={r.code}>{r.code}</span>
                    <span className="font-medium text-ink group-hover:text-accent-ink">{r.name}</span>
                  </Link>
                </th>
                {showArea && (
                  <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">
                    <span className="dot mr-2" style={{ background: r.area.color }} />
                    {r.area.name}
                  </td>
                )}
                <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.tier ? tierText(r.tier) : <span className="text-faint">–</span>}</td>
                {support && <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.supporter ?? <span className="text-faint">–</span>}</td>}
                {manager && <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.manager ?? <span className="text-faint">–</span>}</td>}
                {owner && <td className="border-b border-line px-3 py-2.5 whitespace-nowrap text-ink-2">{r.owner ?? <span className="text-faint">–</span>}</td>}
                <td className="max-w-[280px] border-b border-line px-3 py-2.5 text-ink-2">
                  <span className="line-clamp-2">{r.stack || <span className="text-faint">Not recorded</span>}</span>
                </td>
                <td className="border-b border-line px-3 py-2.5">
                  <span className={sup.chip} title={r.supportDetail ?? undefined}>{sup.label}</span>
                </td>
                {devs && <td className="border-b border-line px-3 py-2.5 text-right font-mono text-ink-2">{r.developers || <span className="text-faint">–</span>}</td>}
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
