"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Panel } from "./ui";

/** Told to forms opened on the page that shows what they change: saving and Cancel close them, and nobody is sent anywhere. */
const Here = createContext<{ close: (saved?: boolean) => void } | null>(null);
export const useInPlace = () => useContext(Here);

/** Sent when someone chose to leave and lose what they typed. */
export const DISCARD = "atlas:discard";

function useOpener() {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  // After closing, the keyboard goes back to the button that opened the form, so Tab carries on from there.
  const [back, setBack] = useState(false);
  const close = useCallback((s = false) => {
    setOpen(false);
    setSaved(s);
    setBack(true);
  }, []);
  const start = () => {
    setSaved(false);
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const drop = () => setOpen(false);
    window.addEventListener(DISCARD, drop);
    return () => window.removeEventListener(DISCARD, drop);
  }, [open]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(t);
  }, [saved]);
  return { open, saved, back, start, close };
}

/** The open form: the first box is ready to type in, and Escape closes it while nothing has been typed. */
function FormBox({ close, className = "", children }: { close: (saved?: boolean) => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>("input:not([type=hidden]):not([type=radio]):not([type=checkbox]),select,textarea");
    first?.focus();
    if (first instanceof HTMLInputElement && first.type === "text") first.select();
  }, []);
  const here = useMemo(() => ({ close }), [close]);
  return (
    <div
      ref={box}
      className={className}
      onInput={() => {
        touched.current = true;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !touched.current) close();
      }}
    >
      <Here.Provider value={here}>{children}</Here.Provider>
    </div>
  );
}

function OpenButton({ focus, onClick, className, about, spoken, children }: { focus: boolean; onClick: () => void; className: string; about: string; spoken?: string; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focus) return;
    button.current?.focus({ preventScroll: true });
    // After a long form closes, its button and "Saved" may be above the window.
    button.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  return (
    <button ref={button} type="button" data-edit={about} aria-label={spoken} title={spoken} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

const Pencil = () => (
  <svg viewBox="0 0 16 16" className="size-3.5 flex-none" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.8 2.7 13.3 5.2 5.5 13H3v-2.5zM9 4.5 11.5 7" /></svg>
);
const SavedNote = () => <span role="status" className="text-[12.5px] font-medium whitespace-nowrap text-active">Saved ✓</span>;

/**
 * A value that opens its own small form where it stands. Plain text is one big button; a value that holds
 * links or several people (`holds`) keeps them working and gets a pencil beside it. Without a value: "+ Add".
 */
export function InPlace({ label, form, children, holds = false, chip = false, className = "" }: { label: string; form: ReactNode; children?: ReactNode; holds?: boolean; chip?: boolean; className?: string }) {
  const o = useOpener();
  if (o.open) return <FormBox close={o.close} className={chip ? "w-full max-w-[420px] rounded-[12px] border border-accent-line bg-panel p-4" : `min-w-0 flex-1 rounded-[12px] border border-accent-line bg-panel-2 p-3 ${className}`}>{form}</FormBox>;
  if (!children)
    return (
      <span className="inline-flex items-center gap-2">
        <OpenButton focus={o.back} about={label} spoken={`Add ${label}`} onClick={o.start} className="link -mx-1.5 cursor-pointer rounded-[7px] px-1.5 py-0.5 text-left text-[13.5px] hover:bg-raise">+ Add</OpenButton>
        {o.saved && <SavedNote />}
      </span>
    );
  if (holds)
    return (
      <div className={`flex min-w-0 flex-1 items-start gap-2 ${className}`}>
        <div className="min-w-0 flex-1">{children}</div>
        {o.saved && <SavedNote />}
        <OpenButton focus={o.back} about={label} spoken={`Change ${label}`} onClick={o.start} className="-my-1 flex size-7 flex-none cursor-pointer items-center justify-center rounded-[7px] text-faint hover:bg-raise hover:text-ink"><Pencil /></OpenButton>
      </div>
    );
  return (
    <span className={`flex min-w-0 items-start gap-2 ${chip ? "" : "flex-1"} ${className}`}>
      <OpenButton
        focus={o.back}
        about={label}
        spoken={`Change ${label}`}
        onClick={o.start}
        className={chip ? "chip cursor-pointer hover:border-accent-line hover:bg-accent-bg [&>svg]:size-3 [&>svg]:text-faint" : "group -mx-2 -my-0.5 flex min-w-0 cursor-pointer items-start gap-2 rounded-[7px] px-2 py-0.5 text-left hover:bg-raise [&>svg]:mt-[0.3em] [&>svg]:text-faint hover:[&>svg]:text-ink"}
      >
        <span className={chip ? "inline-flex items-center gap-1.5" : "min-w-0 break-words"}>{children}</span>
        <Pencil />
      </OpenButton>
      {o.saved && <SavedNote />}
    </span>
  );
}

/** A panel whose whole content can be swapped for one form, for filling in many boxes at once. */
export function EditablePanel({ title, sub, action, edit, form, children }: { title: string; sub?: ReactNode; action?: ReactNode; edit: string; form: ReactNode; children: ReactNode }) {
  const o = useOpener();
  const body = useRef<HTMLDivElement>(null);
  // The big form replaces any small one open inside it.
  const start = () => {
    if (!body.current?.querySelector("form[data-unsaved]") || window.confirm("You have a change here that isn't saved. Lose it?")) o.start();
  };
  return (
    <Panel
      title={title}
      sub={sub}
      action={
        <span className="flex items-center gap-4">
          {o.saved && <SavedNote />}
          {action}
          {!o.open && <OpenButton focus={o.back} about={`all of ${title}`} spoken={`${edit}: ${title}`} onClick={start} className="link cursor-pointer">{edit}</OpenButton>}
        </span>
      }
    >
      <div ref={body}>{o.open ? <FormBox close={o.close}>{form}</FormBox> : children}</div>
    </Panel>
  );
}

/** "+ Add …": opens an empty form right under the list it adds to. */
export function AddHere({ label, title, form }: { label: string; title: string; form: ReactNode }) {
  const o = useOpener();
  if (o.open)
    return (
      <FormBox close={o.close} className="mt-3 rounded-[12px] border border-accent-line bg-panel-2 p-4">
        <h3 className="mb-3 text-[15px] font-semibold">{title}</h3>
        {form}
      </FormBox>
    );
  return (
    <div className="mt-3 flex items-center gap-3">
      <OpenButton focus={o.back} about={label} onClick={o.start} className="btn">{label}</OpenButton>
      {o.saved && <SavedNote />}
    </div>
  );
}
