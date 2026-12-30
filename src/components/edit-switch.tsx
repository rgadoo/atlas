"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { lock } from "@/app/admin/actions";

const Pencil = () => (
  <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.8 2.7 13.3 5.2 5.5 13H3v-2.5zM9 4.5 11.5 7" /></svg>
);

/** Says whether this browser can change things, on every page, and turns it on or off without losing your place. */
export function EditSwitch({ on }: { on: boolean }) {
  const path = usePathname();
  const query = new URLSearchParams(useSearchParams());
  // An open form needs editing on, so turning it off goes back to the page being read.
  query.delete("edit");
  query.delete("saved");
  const here = path === "/admin" ? "/admin" : query.size ? `${path}?${query}` : path;
  if (!on)
    return path === "/admin" ? null : (
      <Link href={`/admin?next=${encodeURIComponent(here)}`} className="btn px-3 py-1.5 text-[13px] whitespace-nowrap">
        <Pencil /> Turn on editing
      </Link>
    );
  return (
    <form action={lock} className="flex items-center gap-2.5 rounded-[10px] border border-accent-line bg-accent-bg py-1 pr-1 pl-3 text-[13px] whitespace-nowrap text-accent-ink">
      <input type="hidden" name="next" value={here} />
      <span className="flex items-center gap-1.5"><Pencil /> Editing is on</span>
      <button className="cursor-pointer rounded-[7px] border border-accent-line bg-panel px-2 py-0.5 text-ink hover:bg-raise">Turn off</button>
    </form>
  );
}
