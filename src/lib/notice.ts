/** The message a page shows after a save sent someone back to it. The key travels in the address as ?saved=<key>. */
import { safePath } from "./admin-token";

export const NOTICE = {
  "1": "Saved. Every page shows the change.",
  added: "Added.",
  removed: "Removed.",
  archived: "Archived. Its history is kept, and you can bring it back.",
  restored: "Back in use.",
  same: "Nothing had changed.",
} as const;

/** `path` with the message added, keeping its own parameters and #place. */
export function withNotice(path: string, key: keyof typeof NOTICE = "1"): string {
  const u = new URL(path, "http://atlas.local");
  u.searchParams.set("saved", key);
  return `${u.pathname}${u.search}${u.hash}`;
}

/** Where a form sends people after saving: its hidden "back" box when that is a path in Atlas. */
export const backFrom = (fd: FormData, fallback: string) => safePath(fd.get("back")) ?? fallback;
