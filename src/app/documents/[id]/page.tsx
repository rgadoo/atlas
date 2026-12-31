import { prisma } from "@/lib/db";
import { recordTitle } from "@/lib/title";
import { firstParam } from "@/lib/format";
import { DocumentView } from "../document-view";

export const generateMetadata = recordTitle((id) => prisma.document.findUnique({ where: { id }, select: { title: true } }).then((r) => r?.title));

/** One document. ?edit=1 opens its form (needs editing). */
export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  return <DocumentView id={(await params).id} edit={firstParam((await searchParams).edit) === "1"} />;
}
