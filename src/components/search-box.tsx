"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

type Found = { kind: "app" | "person" | "technology" | "document" | "question"; name: string; sub: string; href: string };
const KIND: Record<Found["kind"], string> = { app: "Application", person: "Person", technology: "Technology", document: "Document", question: "Report" };

/**
 * Offers matching apps, people, technologies and documents while typing; picking one opens its page.
 * Enter without picking opens what is called exactly that, else searches every fact. ⌘K / Ctrl+K puts the cursor here from anywhere.
 */
export function SearchBox() {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<{ q: string; found: Found[] }>({ q: "", found: [] });
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const q = text.trim();
  const found = q ? answer.found : [];
  const shown = open && q !== "" && answer.q !== "";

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

  useEffect(() => {
    if (!q) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/find/suggest?q=${encodeURIComponent(q)}`, { signal: stop.signal });
        if (res.ok) {
          setAnswer({ q, found: await res.json() });
          setAt(-1);
        }
      } catch {
        // Offline or replaced by a newer search: Enter still works.
      }
    }, 140);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [q]);

  const go = (href: string) => {
    setOpen(false);
    setText("");
    input.current?.blur();
    router.push(href);
  };
  const everything = `/find?q=${encodeURIComponent(q)}`;
  const last = found.length;
  /** Somebody who typed a whole name or code and pressed Enter wants that page, not a report about it. */
  const enter = async () => {
    if (at === last) return go(everything);
    if (at >= 0) return go(found[at]!.href);
    let list = answer.found;
    if (answer.q !== q)
      try {
        const res = await fetch(`/find/suggest?q=${encodeURIComponent(q)}`);
        list = res.ok ? await res.json() : [];
      } catch {
        list = [];
      }
    const same = list.filter((f) => f.kind !== "document" && [f.name, ...f.sub.split(/[,·]/)].some((x) => x.trim().toLowerCase() === q.toLowerCase()));
    // Words like "backup" are in no app's name: only a report answers them.
    const report = list.length > 0 && list.every((f) => f.kind === "question") ? list[0] : undefined;
    go((same.find((f) => f.name.toLowerCase() === q.toLowerCase()) ?? (same.length === 1 ? same[0] : undefined) ?? report)?.href ?? everything);
  };

  return (
    <form
      action="/find"
      role="search"
      className="relative flex min-w-0 flex-[1_1_200px] items-center gap-2.5 rounded-[10px] border border-line bg-panel px-3.5 py-2 text-[13.5px] focus-within:border-ink-2 lg:max-w-[520px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (q) void enter();
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <svg viewBox="0 0 16 16" className="size-4 flex-none text-faint" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
      <input
        ref={input}
        name="q"
        type="search"
        value={text}
        autoComplete="off"
        role="combobox"
        aria-label="Search apps, people, technology and documents"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
        placeholder="Search apps, people, technology, documents…"
        className="min-w-0 flex-1 bg-transparent py-0.5 outline-none placeholder:text-faint"
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (!shown || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          setAt((n) => (e.key === "ArrowDown" ? (n >= last ? 0 : n + 1) : n <= 0 ? last : n - 1));
        }}
      />
      <span className="kbd hidden sm:inline" aria-hidden="true">⌘K</span>
      {shown && (
        <ul id={`${id}-list`} role="listbox" aria-label="Matches" className="absolute top-full right-0 left-0 z-30 mt-1.5 max-h-[70vh] overflow-y-auto rounded-[12px] border border-line-2 bg-panel p-1.5 shadow-xl">
          {found.map((f, i) => (
            <li
              key={f.href}
              id={`${id}-${i}`}
              role="option"
              aria-selected={at === i}
              // Pressing must not take the focus first: that would close the list before the click arrives.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(f.href)}
              onMouseMove={() => setAt(i)}
              className={`flex cursor-pointer items-baseline gap-3 rounded-lg px-3 py-2 ${at === i ? "bg-raise" : ""}`}
            >
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
                {f.name}
                {f.sub && <span className="ml-2 font-normal text-mute">{f.sub}</span>}
              </span>
              <span className="flex-none text-[12.5px] text-faint">{KIND[f.kind]}</span>
            </li>
          ))}
          <li
            id={`${id}-${last}`}
            role="option"
            aria-selected={at === last}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => go(everything)}
            onMouseMove={() => setAt(last)}
            className={`cursor-pointer rounded-lg px-3 py-2 text-[14px] text-accent-ink ${at === last ? "bg-raise" : ""} ${found.length ? "mt-1 border-t border-line" : ""}`}
          >
            {found.length ? `Search every fact for “${q}”` : `No name matches. Search every fact for “${q}”`}
          </li>
        </ul>
      )}
    </form>
  );
}
