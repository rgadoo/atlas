"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** The app header's one button for changes: it edits the tab you are on, without leaving the app. */
export function AppEditButton({ base, appId, labels }: { base: string; appId: string; labels: { people: string; technology: string } }) {
  const path = usePathname();
  const editing = useSearchParams().has("edit");
  const here = path.toLowerCase().slice(base.length).replace(/\/$/, "");
  if (editing) return null;
  const to: Record<string, [string, string]> = {
    "": [`${base}?edit=details`, "Edit details"],
    "/people": [`${base}/people?edit=1`, `Edit ${labels.people}`],
    "/technology": [`${base}/technology?edit=1`, `Edit ${labels.technology}`],
    "/integrations": [`/integrations/new?app=${appId}&back=${encodeURIComponent(`${base}/integrations`)}`, "+ Add an integration"],
    "/notes": [`/documents/new?app=${base.split("/").pop()!}`, "+ Add a document"],
  };
  const t = to[here];
  if (!t) return null;
  return (
    <Link href={t[0]} className="btn btn-pri whitespace-nowrap">
      {t[1]}
    </Link>
  );
}
