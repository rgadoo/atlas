/** Building the FormState that admin save actions return (see components/form-kit). */
import type { FormState } from "@/components/form-kit";

export const LOCKED = "The admin area is locked. Unlock it again to save.";
export const failed = (s: FormState, error: string): FormState => ({ error, saved: false, n: s.n + 1 });
export const done = (s: FormState): FormState => ({ error: null, saved: true, n: s.n + 1 });
