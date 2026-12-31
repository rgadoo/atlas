import { prisma } from "@/lib/db";
import { recordTitle } from "@/lib/title";
import { notFound } from "next/navigation";
import { getAppDetail } from "@/lib/data";
import { firstParam } from "@/lib/format";
import { DocumentView } from "@/app/documents/document-view";

export const generateMetadata = recordTitle((id) => prisma.document.findUnique({ where: { id }, select: { title: true } }).then((r) => r?.title));

/** One of the app's documents, with the app's header and tabs still around it. ?edit=1 opens its form. */
export default async function AppDocumentPage({ params, searchParams }: PageProps<"/applications/[code]/notes/[id]">) {
  const { code, id } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  return <DocumentView id={id} edit={firstParam((await searchParams).edit) === "1"} within={{ code: detail.app.code }} />;
}
