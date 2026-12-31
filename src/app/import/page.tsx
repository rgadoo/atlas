import { pageTitle } from "@/lib/title";
import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getShell, getToday } from "@/lib/data";
import { ago, firstParam, plural } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { FormHeader } from "@/components/form-header";
import { UploadForm } from "./upload-form";

const RULES = [
  ["Billing Hub (BHB)", "Name Billing Hub, code BHB"],
  ["Sam Ortiz*, Riya Kapoor", "Two people; * marks the primary owner or lead"],
  ["TBD, Developer (Open)", "Open positions on that role"],
  ["NA, N/A, None", "Nobody in that role"],
  ["Blank cell", "Leaves what Atlas has"],
  [".NET 8, SQL 2019 (AWS)", "Matched to technologies and their support dates"],
  ["Same app twice", "If the rows disagree, you pick which one counts"],
  ["TOTAL, All other apps", "Left out: not an application"],
  ["A column Atlas doesn’t know", "Kept as a new fact about each app"],
];

const STATUS = { draft: "chip chip-warn", applied: "chip chip-ok", discarded: "chip", undone: "chip" } as const;
const STATUS_LABEL = { draft: "Draft", applied: "Applied", discarded: "Discarded", undone: "Undone" } as const;

export const generateMetadata = pageTitle("Bring in a spreadsheet");

export default async function ImportPage({ searchParams }: PageProps<"/import">) {
  await connection();
  const asked = uuid(firstParam((await searchParams).source));
  await requireAdmin(asked ? `/import?source=${asked}` : "/import");
  const [runs, shell, today, feeds] = await Promise.all([
    prisma.changeSet.findMany({ where: { source: "import" }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, fileName: true, status: true, createdAt: true, appliedAt: true, counts: true } }),
    getShell(),
    getToday(),
    prisma.dataFeed.findMany({ where: { kind: "spreadsheet" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const source = feeds.find((f) => f.id === asked) ?? null;

  return (
    <div className="max-w-[980px]">
      <FormHeader in={{ href: "/data", label: "Add data" }} title={source ? <>A newer copy of <span className="inline-block first-letter:uppercase">{source.name}</span></> : "Bring in a spreadsheet"} sub="A list of applications, a staff list with phone numbers, or a holiday sheet. Atlas works out which. Next you check what each column is and every change it makes. Nothing is ever deleted." />

      {shell.isSample && (
        <div className="mb-5 rounded-[14px] border border-warn-line bg-warn-bg p-4 text-[13.5px] text-warn-ink">
          <div className="font-semibold text-warn-ink">The fictional sample is loaded</div>
          <p className="mt-1 leading-relaxed">
            Importing now mixes your apps with made-up ones. To start from an empty database, add <code className="kbd">SEED_SAMPLE_DATA=false</code> to the <code className="kbd">.env</code> next to
            docker-compose.yml, then run <code className="kbd">docker compose run --rm tools npx prisma migrate reset --force</code> and <code className="kbd">docker compose up -d app</code>.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-5">
          <section className="panel p-5">
            <Fresh><UploadForm key={source?.id ?? ""} sources={feeds} chosen={source?.id ?? ""} /></Fresh>
          </section>

          <section className="panel p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Recent imports</h2>
            {runs.length === 0 ? (
              <p className="text-[13.5px] text-mute">None yet. Your first upload shows up here.</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <tbody>
                  {runs.map((r) => {
                    const c = r.counts as { added?: number; updated?: number; people?: number } | null;
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/import/${r.id}`} className="font-medium hover:text-accent-ink">{r.fileName}</Link>
                        </td>
                        <td className="py-2.5 pr-3"><span className={STATUS[r.status]}>{STATUS_LABEL[r.status]}</span></td>
                        <td className="py-2.5 pr-3 text-mute">{r.status === "applied" && c?.people !== undefined ? `${plural(c.people, "person", "people")} updated` : r.status === "applied" && c ? `${c.added ?? 0} new · ${c.updated ?? 0} updated` : ""}</td>
                        <td className="py-2.5 text-right whitespace-nowrap text-faint">{ago(r.appliedAt ?? r.createdAt, today)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <details className="panel p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">How messy cells are read</summary>
          <div className="mt-3">
          <table className="w-full text-[13.5px]">
            <tbody>
              {RULES.map(([a, b]) => (
                <tr key={a} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-3 font-mono text-[12.5px] text-ink-2">{a}</td>
                  <td className="py-2.5 text-mute">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-[13px] leading-relaxed text-mute">
            Apps are matched by code first, then by name. Only columns in the file change anything, and apps missing from the file are listed, never deleted.
          </p>
          </div>
        </details>
      </div>
    </div>
  );
}
