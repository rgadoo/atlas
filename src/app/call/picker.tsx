"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { appsIn } from "@/lib/cover";

export type Pickable = { code: string; name: string };

/** Pick applications by typing, or paste the message that names them. */
export function Picker({ apps, picked, keep = "", word }: { apps: Pickable[]; picked: string[]; /** The rest of the address to keep, such as the day. */ keep?: string; word: string }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [none, setNone] = useState(false);
  const q = text.trim().toLowerCase();
  const chosen = picked.flatMap((c) => apps.find((a) => a.code === c) ?? []);
  const left = apps.filter((a) => !picked.includes(a.code));
  const starts = (a: Pickable) => a.name.toLowerCase().startsWith(q) || a.code.toLowerCase().startsWith(q);
  const match = q ? left.filter((a) => a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q)).sort((a, b) => Number(starts(b)) - Number(starts(a))).slice(0, 7) : [];
  const show = (codes: string[]) => {
    setText("");
    setAt(0);
    setNone(false);
    const p = new URLSearchParams(keep);
    // A list picked by hand replaces a whole area.
    if (codes.length) { p.delete("area"); p.set("apps", codes.join(",")); }
    router.push(`/call${p.size ? `?${p}` : ""}`, { scroll: false });
  };
  /** Every application a pasted text names. */
  const read = (t: string): boolean => {
    const found = appsIn(t, left).map((a) => a.code);
    if (found.length) show([...picked, ...found]);
    return found.length > 0;
  };

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-line-2 bg-panel px-3 py-2 focus-within:border-ink-2">
        {chosen.map((a) => (
          <span key={a.code} className="flex items-center gap-1 rounded-[8px] bg-accent-bg py-1 pr-1 pl-2.5 text-[14px] text-accent-ink">
            {a.name}
            <button type="button" aria-label={`Remove ${a.name}`} onClick={() => show(picked.filter((c) => c !== a.code))} className="cursor-pointer rounded px-1.5 hover:bg-raise">×</button>
          </span>
        ))}
        <input
          value={text}
          role="combobox"
          aria-label={`Add ${word}, or paste a message that names them`}
          aria-expanded={match.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={match.length ? `${id}-${at}` : undefined}
          autoComplete="off"
          placeholder={chosen.length ? "Add another" : `Type ${word}, or paste the message you got`}
          className="min-w-[210px] flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-faint"
          onChange={(e) => { setText(e.target.value); setAt(0); setNone(false); }}
          onPaste={(e) => { if (read(e.clipboardData.getData("text"))) e.preventDefault(); }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !text && picked.length) return show(picked.slice(0, -1));
            if (e.key === "Escape") return setText("");
            if (match.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              setAt((n) => (n + (e.key === "ArrowDown" ? 1 : match.length - 1)) % match.length);
            }
            if (e.key === "Enter" && q) {
              e.preventDefault();
              if (match[at]) show([...picked, match[at].code]);
              else if (!read(text)) setNone(true);
            }
          }}
        />
      </div>
      {match.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label="Matches" className="absolute top-full right-0 left-0 z-20 mt-1.5 rounded-[12px] border border-line-2 bg-panel p-1.5 shadow-xl">
          {match.map((a, i) => (
            <li key={a.code} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setAt(i)} onClick={() => show([...picked, a.code])} className={`cursor-pointer rounded-lg px-3 py-2 text-[14.5px] ${i === at ? "bg-raise" : ""}`}>
              {a.name} <span className="ml-1 text-[13px] text-faint">{a.code}</span>
            </li>
          ))}
        </ul>
      )}
      {none && <p role="alert" className="mt-2 text-[13.5px] text-watch">Nothing with that name. Try part of the name, or its code.</p>}
    </div>
  );
}

/** The day to ask about. */
export function DayField({ value, keep }: { value: string; keep: string }) {
  const router = useRouter();
  return (
    <input
      key={value}
      type="date"
      aria-label="Another day"
      defaultValue={value}
      className="field w-auto py-1.5 text-[14px]"
      onChange={(e) => {
        if (!/^20\d\d-/.test(e.target.value)) return;
        const p = new URLSearchParams(keep);
        p.set("day", e.target.value);
        router.push(`/call?${p}`, { scroll: false });
      }}
    />
  );
}

/** Puts the list on the clipboard as plain text, ready for a chat or an email. */
export function CopyButton({ text }: { text: string }) {
  const [said, setSaid] = useState("Copy as text");
  return (
    <button type="button" className="btn print:hidden" aria-live="polite" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text);
        setSaid("Copied");
      } catch {
        setSaid("Couldn’t copy");
      }
      setTimeout(() => setSaid("Copy as text"), 2000);
    }}>{said}</button>
  );
}
