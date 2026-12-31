"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { UnlockForm } from "@/app/admin/unlock-form";

/** Asks for the editing key over the page you are on, so turning editing on never takes you away from it. */
export function UnlockButton({ children, className = "btn" }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const query = new URLSearchParams(useSearchParams());
  query.delete("saved");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{children}</button>
      {open && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          aria-label="Turn on editing"
          onClose={() => setOpen(false)}
          className="panel m-auto w-[min(440px,calc(100vw-32px))] p-7 whitespace-normal text-ink backdrop:bg-black/50"
        >
          <h2 className="text-[22px] font-semibold tracking-tight">Turn on editing</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-mute">Type the editing key once. This browser can then change things for 12 hours, and you stay on this page.</p>
          <UnlockForm next={query.size ? `${path}?${query}` : path} />
          <div className="mt-3 flex items-center gap-4 text-[13.5px]">
            <button type="button" onClick={() => setOpen(false)} className="cursor-pointer text-mute hover:text-ink">Cancel</button>
            <Link href="/admin" className="ml-auto text-mute hover:text-ink">No key set up yet?</Link>
          </div>
        </dialog>
      )}
    </>
  );
}
