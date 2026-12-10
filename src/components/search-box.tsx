"use client";

import { useEffect, useRef } from "react";

/** Searches apps, people and technology by opening Explore filtered to the query. ⌘K / Ctrl+K focuses it. */
export function SearchBox() {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form action="/explore" role="search" className="flex w-[520px] items-center gap-2.5 rounded-[10px] border border-line bg-panel px-3.5 py-2 text-[13.5px] focus-within:border-line-2">
      <svg viewBox="0 0 16 16" className="size-4 flex-none text-faint" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
      <input ref={input} name="q" type="search" aria-label="Search apps, people and technology" placeholder="Search apps, people, technology…" className="min-w-0 flex-1 bg-transparent py-0.5 outline-none placeholder:text-faint" />
      <span className="kbd" aria-hidden="true">⌘K</span>
    </form>
  );
}
