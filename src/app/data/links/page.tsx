import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { connection } from "next/server";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { appHref, plural } from "@/lib/format";
import { FormHeader } from "@/components/form-header";
import { Empty } from "@/components/ui";
import { setLinkStatus } from "./actions";

const LINK_KIND: Record<string, string> = { repository: "Code repository", pipeline: "Build", security_profile: "Security scan", service: "Service", project: "Project", docs: "Documents" };

export const generateMetadata = pageTitle("Links to confirm");

/** Repositories, builds and scans that look like they belong to an app, for a person to confirm. */
export default async function LinksPage() {
  await connection();
  const [suggested, admin] = await Promise.all([
    prisma.sourceLink.findMany({ where: { status: "suggested", application: { archivedAt: null } }, include: { application: true, dataSource: true }, orderBy: [{ application: { name: "asc" } }] }),
    isAdmin(),
  ]);
  return (
    <div className="max-w-[980px]">
      <FormHeader in={{ href: "/data", label: "Add data" }} title="Links to confirm" sub="Matched by name only. Confirm the right ones and their results count for that app." />
      {suggested.length === 0 ? (
        <Empty>All caught up.</Empty>
      ) : (
        <>
          {!admin && (
            <p className="mb-4 text-[14px] text-mute">
              {plural(suggested.length, "link")} waiting. <Link href="/admin?next=%2Fdata%2Flinks" className="link">Turn on editing to confirm them</Link>
            </p>
          )}
          <ul className="panel px-5 py-2">
            {suggested.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3 last:border-0">
                <div className="min-w-0 flex-[1_1_300px]">
                  <Link href={appHref(l.application.code)} className="text-[15px] font-medium hover:text-accent-ink">{l.application.name}</Link>
                  <div className="truncate text-[13px] text-mute">
                    {LINK_KIND[l.linkKind]} in {l.dataSource.name}: <span className="font-mono text-ink-2">{l.externalRef}</span>
                  </div>
                </div>
                {admin && (
                  <form action={setLinkStatus} className="flex gap-2">
                    <input type="hidden" name="id" value={l.id} />
                    <button name="status" value="linked" className="btn btn-pri px-3 py-1.5 text-[13px]">Yes, link it</button>
                    <button name="status" value="rejected" className="btn px-3 py-1.5 text-[13px]">Not this app</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
