"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** A table row marked data-href opens its page wherever it is clicked. Its own links stay the way in for keyboards. */
export function RowLinks() {
  const router = useRouter();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const at = e.target as Element;
      const row = at.closest?.<HTMLElement>("tr[data-href]");
      // Not when a link or button was meant, or while text is being selected to copy.
      if (!row || at.closest("a,button,input,select,label") || window.getSelection()?.toString()) return;
      if (e.metaKey || e.ctrlKey) window.open(row.dataset.href, "_blank", "noopener");
      else router.push(row.dataset.href!);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);
  return null;
}
