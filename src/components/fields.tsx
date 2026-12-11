/** Form boxes shared by server pages and client editors (no client-only code here, so constants work on both). */
import type { ReactNode } from "react";

export const INPUT = "w-full rounded-[9px] border border-line-2 bg-well px-3 py-2 text-[14px] text-ink outline-none placeholder:text-faint focus:border-faint disabled:opacity-60";

/** A label above its box, with an optional hint beside the label. */
export function Field({ label, hint, children, className = "" }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="flex items-baseline gap-2 text-[13px]">
        <span className="font-medium text-ink-2">{label}</span>
        {hint && <span className="text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Check({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex items-start gap-2.5 text-[13.5px]">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
      <span>
        <span className="font-medium text-ink-2">{label}</span>
        {hint && <span className="block text-[12.5px] text-faint">{hint}</span>}
      </span>
    </label>
  );
}
