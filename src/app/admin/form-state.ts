/** Building the FormState that admin save actions return (see components/form-kit). */
import type { FormState } from "@/components/form-kit";

export const LOCKED = "Editing was turned off. Turn it on again to save (open it in another tab to keep what you typed).";
export const failed = (s: FormState, error: string): FormState => ({ error, saved: false, n: s.n + 1 });
export const done = (s: FormState): FormState => ({ error: null, saved: true, n: s.n + 1 });
/** The form is open on the page that shows what it changes, so saving stays there (components/in-place). */
export const stays = (fd: FormData) => fd.get("stay") === "1";
