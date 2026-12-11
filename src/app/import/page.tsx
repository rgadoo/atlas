import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getShell, getToday } from "@/lib/data";
import { ago } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { UploadForm } from "./upload-form";

const STEPS = [
  { n: 1, title: "Upload", body: "Drop the inventory spreadsheet (.xlsx or .csv). It's kept as a draft; Atlas doesn't change yet." },
  { n: 2, title: "Match columns", body: "Atlas guesses which column is the app name, owner, stack and so on, and remembers your fixes for next time." },
  { n: 3, title: "Answer questions", body: "Names that look like someone already in Atlas, and technology it doesn't know, are asked about once." },
  { n: 4, title: "Review & apply", body: "See every change, app by app, then apply it in one go. Nothing is deleted, and each import is kept." },
];

const RULES = [
  ["Billing Hub (BHB)", "Name Billing Hub, code BHB"],
  ["Sam Ortiz*, Riya Kapoor", "Two people; * marks the primary owner or lead"],
  ["TBD, Developer (Open)", "Open positions on that role"],
  ["NA, N/A, None", "Nobody in that role"],
  ["Blank cell", "Leaves what Atlas has"],
  [".NET 8, SQL 2019 (AWS)", "Matched to technologies and their support dates"],
  ["Same app twice", "The first row counts; later ones are listed"],
];

const STATUS = { draft: "chip chip-warn", applied: "chip chip-ok", discarded: "chip", undone: "chip" } as const;
const STATUS_LABEL = { draft: "Draft", applied: "Applied", discarded: "Discarded", undone: "Undone" } as const;

export default async function ImportPage() {
  await connection();
  await requireAdmin("/import");
  const [runs, shell, today] = await Promise.all([
    prisma.changeSet.findMany({ where: { source: "import" }, orderBy: { createdAt: "desc" }, take: 12, select: { id: true, fileName: true, status: true, createdAt: true, appliedAt: true, counts: true } }),
    getShell(),
    getToday(),
  ]);

  return (
    <div>
      <PageHeader eyebrow="Import" title="Bring in your inventory" sub="Load the app spreadsheet you already have. Atlas cleans it up and shows every change before saving." />

      {shell.isSample && (
        <div className="mb-5 rounded-[14px] border border-warn-line bg-warn-bg p-4 text-[13.5px] text-warn-ink">
          <div className="font-semibold text-warn-ink">The fictional sample is loaded</div>
          <p className="mt-1 leading-relaxed">
            Importing now mixes your apps with made-up ones. To start from an empty database, add <code className="kbd">SEED_SAMPLE_DATA=false</code> to the <code className="kbd">.env</code> next to
            docker-compose.yml, then run <code className="kbd">docker compose run --rm tools npx prisma migrate reset --force</code> and <code className="kbd">docker compose up -d app</code>.
          </p>
        </div>
      )}

      <div className="mb-5 grid grid-cols-4 gap-3">
        {STEPS.map((s) => (
          <div key={s.n} className="panel p-4">
            <span className="flex size-7 items-center justify-center rounded-full bg-raise font-mono text-[12px] text-accent-ink">{s.n}</span>
            <div className="mt-3 text-[15px] font-semibold">{s.title}</div>
            <p className="mt-1 text-[13px] leading-snug text-mute">{s.body}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_420px] gap-5">
        <div className="flex flex-col gap-5">
          <section className="panel p-5">
            <UploadForm />
          </section>

          <section className="panel p-5">
            <h2 className="mb-3 text-[17px] font-semibold">Recent imports</h2>
            {runs.length === 0 ? (
              <p className="text-[13.5px] text-mute">None yet. Your first upload shows up here.</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <tbody>
                  {runs.map((r) => {
                    const c = r.counts as { added?: number; updated?: number } | null;
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/import/${r.id}`} className="font-medium hover:text-accent-ink">{r.fileName}</Link>
                        </td>
                        <td className="py-2.5 pr-3"><span className={STATUS[r.status]}>{STATUS_LABEL[r.status]}</span></td>
                        <td className="py-2.5 pr-3 text-mute">{r.status === "applied" && c ? `${c.added ?? 0} new · ${c.updated ?? 0} updated` : ""}</td>
                        <td className="py-2.5 text-right whitespace-nowrap text-faint">{ago(r.appliedAt ?? r.createdAt, today)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <section className="panel self-start p-5">
          <h2 className="mb-3 text-[17px] font-semibold">How messy cells are read</h2>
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
        </section>
      </div>
    </div>
  );
}
