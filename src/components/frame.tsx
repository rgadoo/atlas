"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The page frame. On a wide window the menu is always there and scrolls on its own when the window is
 * short. On a narrow one it slides in from the Menu button, so the page keeps the full width.
 */
export function Frame({ side, top, children }: { side: ReactNode; top: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Keyboard and screen reader users land in the menu, can't wander behind it, and come back to the button.
    const from = button.current;
    menu.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    // A window made wide again shows the menu beside the page, which must work.
    const wide = window.matchMedia("(min-width: 1024px)");
    const onWide = () => wide.matches && setOpen(false);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      requestAnimationFrame(() => from?.focus());
    };
  }, [open]);

  return (
    <div className="flex min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[10px] focus:bg-ink focus:px-4 focus:py-2.5 focus:text-[14px] focus:text-bg">Skip to the page</a>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden print:hidden" aria-hidden="true" onClick={() => setOpen(false)} />}
      <aside
        id="menu"
        ref={menu}
        // Following a link closes the menu on a narrow window.
        onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
        className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-none flex-col overflow-y-auto overscroll-contain border-r border-line bg-bg px-3 py-5 transition-transform lg:visible lg:sticky lg:top-0 lg:z-10 lg:h-screen lg:w-[232px] lg:translate-x-0 lg:shadow-none print:hidden ${open ? "translate-x-0 shadow-2xl" : "invisible -translate-x-full"}`}
      >
        <button type="button" onClick={() => setOpen(false)} className="btn mb-4 self-end px-3 lg:hidden">Close</button>
        {side}
      </aside>
      <div inert={open} className="min-w-0 flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-5 print:p-0">
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 print:hidden">
          <button ref={button} type="button" data-menu aria-expanded={open} aria-controls="menu" onClick={() => setOpen(true)} className="btn px-3 lg:hidden">
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" /></svg>
            Menu
          </button>
          {top}
        </div>
        <main id="content" tabIndex={-1} className="outline-none">{children}</main>
      </div>
    </div>
  );
}
