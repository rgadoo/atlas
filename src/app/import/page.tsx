import Link from "next/link";
import { PageHeader } from "@/components/ui";

const STEPS = [
  { n: 1, title: "Upload", body: "Drop the inventory spreadsheet (.xlsx or .csv). Nothing is saved yet." },
  { n: 2, title: "Match columns", body: "Atlas guesses which column is the app name, owner, stack and so on. Fix any wrong guesses." },
  { n: 3, title: "Clean up", body: "Cells like “Sam Ortiz; Riya Kapoor; TBD” are split into people. “TBD” becomes an open position, “NA” means nobody. Names that look alike are matched to people already in Atlas." },
  { n: 4, title: "Review & apply", body: "See what will be added or changed, app by app, then apply. Every import is kept so it can be traced." },
];

const RULES = [
  ["Several people in one cell", "Split on ; , / and new lines"],
  ["TBD, Vacant, Open", "Open position on that role"],
  ["NA, N/A, None", "Role left empty on purpose"],
  [".NET 8, SQL Server 2019", "Matched to technologies and their support dates"],
  ["Same person, different spelling", "Matched by alias, or asked once"],
];

export default function ImportPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Import"
        title="Bring in your inventory"
        sub="Load the app spreadsheet you already have. Atlas cleans it up and shows every change before saving."
        right={<a href="/import/template.csv" className="btn">Download template</a>}
      />
      <div className="mb-5 grid grid-cols-4 gap-3">
        {STEPS.map((s) => (
          <div key={s.n} className="panel p-4">
            <span className="flex size-7 items-center justify-center rounded-full bg-raise font-mono text-[12px] text-accent">{s.n}</span>
            <div className="mt-3 text-[15px] font-semibold">{s.title}</div>
            <p className="mt-1 text-[13px] leading-snug text-mute">{s.body}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[1fr_420px] gap-5">
        <section className="flex min-h-[260px] flex-col items-center justify-center rounded-[14px] border border-dashed border-line-2 p-8 text-center">
          <div className="text-[17px] font-semibold">Spreadsheet upload is the next milestone</div>
          <p className="mt-2 max-w-[440px] text-[14px] text-mute">
            Until it lands, fill in the template so your inventory is ready to load. Atlas ships with fictional sample data so you can try it first.
          </p>
          <div className="mt-4 flex gap-2">
            <a href="/import/template.csv" className="btn btn-pri">Download template</a>
            <Link href="/applications" className="btn">See current apps</Link>
          </div>
        </section>
        <section className="panel p-5">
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
        </section>
      </div>
    </div>
  );
}
