"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { NOTICE } from "@/lib/notice";

/** The short "Saved" message after a form sends you back to the page you came from (?saved=…). */
export function Notice() {
  const key = useSearchParams().get("saved");
  const [seen, setSeen] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  if (key !== seen) {
    setSeen(key);
    if (key && Object.hasOwn(NOTICE, key)) setText(NOTICE[key as keyof typeof NOTICE]);
  }
  useEffect(() => {
    if (!key) return;
    // Taken out of the address, so a reload or a shared link doesn't say it again.
    const u = new URL(window.location.href);
    u.searchParams.delete("saved");
    window.history.replaceState(null, "", u);
  }, [key]);
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setText(null), 5000);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4 print:hidden">
      {text && <div className="rounded-[12px] border border-ok-line bg-ok-bg px-5 py-3 text-[14px] font-medium text-ok-ink shadow-lg">{text}</div>}
    </div>
  );
}
