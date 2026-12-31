"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export type FilterOption = { value: string; label: string; count?: number };
export type FilterDef = { key: string; label: string; options: FilterOption[]; value: string };

/**
 * A row of filters kept in the address (?area=FIN&role=developer), so a filtered page can be shared or
 * bookmarked. A choice applies at once; typing in the search box applies after a short pause. Other
 * parameters on the page (a view, a quick filter) are kept. `params` is the page's current query.
 */
export function FilterBar({
  filters,
  search,
  params,
  shown,
}: {
  filters: FilterDef[];
  search?: { key: string; placeholder: string; value: string };
  params: Record<string, string>;
  /** "12 of 40 people" style summary, shown when anything is filtered. */
  shown?: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const searched = search?.value ?? "";
  const [text, setText] = useState(searched);
  // The search this box last sent, and the one the page last showed: when the page's search changes and
  // it isn't the one sent from here (Back, a link, Clear), the box follows it.
  const [sent, setSent] = useState(searched);
  const [seen, setSeen] = useState(searched);
  if (searched !== seen) {
    setSeen(searched);
    if (searched !== sent) {
      setText(searched);
      setSent(searched);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // The query asked for but maybe not shown yet, so a change made while another loads keeps both.
  // Both are refs because the search timer calls `go` from an older render.
  const asked = useRef<string | null>(null);
  const shownQuery = new URLSearchParams(params).toString();
  const shownRef = useRef(shownQuery);
  useEffect(() => {
    shownRef.current = shownQuery;
    asked.current = null;
  }, [shownQuery]);

  const go = (change: Record<string, string | null>) => {
    const q = new URLSearchParams(asked.current ?? shownRef.current);
    for (const [k, v] of Object.entries(change)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    asked.current = q.toString();
    start(() => router.replace(q.size ? `${path}?${q}` : path, { scroll: false }));
  };
  const keys = [...filters.map((f) => f.key), ...(search ? [search.key] : [])];
  const [unfolded, setUnfolded] = useState(false);
  const chosen = filters.filter((f) => f.value).length;
  const active = filters.some((f) => f.value) || !!search?.value;

  return (
    <div role="search" aria-label="Filters" className={`mb-5 flex flex-wrap items-center gap-2 transition-opacity ${pending ? "opacity-60" : ""}`}>
      {search && (
        <input
          type="search"
          value={text}
          placeholder={search.placeholder}
          aria-label={search.placeholder}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              const next = v.trim().slice(0, 80);
              setSent(next);
              go({ [search.key]: next || null });
            }, 300);
          }}
          className="w-full rounded-[9px] sm:w-[270px] border border-line-2 bg-well px-3 py-1.5 text-[13.5px] text-ink outline-none placeholder:text-faint focus:border-faint"
        />
      )}
      <button type="button" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)} className="btn w-full py-2 text-[13.5px] sm:hidden">
        {unfolded ? "Hide filters" : `Filters${chosen ? ` (${chosen} on)` : ""}`}
      </button>
      {filters.map((f) => (
        <select
          key={f.key}
          value={f.value}
          aria-label={f.label}
          onChange={(e) => go({ [f.key]: e.target.value || null })}
          className={`field ${unfolded ? "" : "max-sm:hidden"} w-full sm:w-auto sm:max-w-[240px] py-1.5 text-[13.5px] ${f.value ? "border-accent-line bg-accent-bg text-accent-ink" : ""}`}
        >
          <option value="">{`Any ${f.label.toLowerCase()}`}</option>
          {/* A value from an old link that matches nothing now: shown, so it can be seen and cleared. */}
          {f.value && !f.options.some((o) => o.value === f.value) && <option value={f.value}>{`Not found: ${f.value.length > 24 ? `${f.value.slice(0, 24)}…` : f.value}`}</option>}
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
              {o.count !== undefined ? ` (${o.count})` : ""}
            </option>
          ))}
        </select>
      ))}
      {active && (
        <button
          type="button"
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setText("");
            setSent("");
            go(Object.fromEntries(keys.map((k) => [k, null])));
          }}
          className="px-1.5 text-[13px] text-mute hover:text-ink"
        >
          Clear filters
        </button>
      )}
      {active && shown && <span className="ml-auto text-[13px] text-mute">{shown}</span>}
    </div>
  );
}
