"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";

/**
 * Starts a form afresh each time its page is opened. Next keeps recent pages alive, hidden, and shows the same
 * one again even when the address asks for another app (?app=…), so without this a form could still hold the
 * last app and cancelled text. Going back with the browser's Back button keeps what was typed.
 */
export function Fresh({ children }: { children: ReactNode }) {
  return <Fragment key={useRouter().bfcacheId}>{children}</Fragment>;
}

/**
 * What the form was opened with, sent back with the save so Atlas notices if somebody else changed it
 * meanwhile. It keeps its first value: the page may refresh around a form that is being filled in.
 */
export function OpenedWith({ value }: { value: string }) {
  const [first] = useState(value);
  return <input type="hidden" name="was" value={first} />;
}
