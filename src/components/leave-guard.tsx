"use client";

import { useEffect } from "react";
import { DISCARD } from "./in-place";

const QUESTION = "You have changes here that aren't saved. Leave and lose them?";
/** Pages visited before are kept but hidden, so only forms on screen count. */
const unsaved = () => [...document.querySelectorAll<HTMLFormElement>("form[data-unsaved]")].filter((f) => f.getClientRects().length > 0);

/** Asks before a link, a reload or closing the tab throws away what was typed into a form. */
export function LeaveGuard() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download") || link.getAttribute("href")!.startsWith("#")) return;
      const forms = unsaved();
      // A link inside the form itself is its Cancel, except in the review of a file, which is full of links.
      if (!forms.length || forms.some((f) => f.contains(link) && !f.hasAttribute("data-review"))) return;
      if (window.confirm(QUESTION)) {
        // Pages left behind are kept, so the forms open on them are told to close.
        window.dispatchEvent(new Event(DISCARD));
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (unsaved().length) e.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);
  return null;
}
