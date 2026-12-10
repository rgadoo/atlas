import { notFound, redirect } from "next/navigation";
import { getAppDetail } from "@/lib/data";
import { appHref } from "@/lib/format";

/** History now lives with the notes, on one tab. Old links still work. */
export default async function HistoryPage({ params }: PageProps<"/applications/[code]/history">) {
  const { code } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  redirect(appHref(detail.app.code, "/notes"));
}
