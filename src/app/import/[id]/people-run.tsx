import Link from "next/link";
import { prisma } from "@/lib/db";
import { getToday, getVocab } from "@/lib/data";
import { ago, plural, weekday } from "@/lib/format";
import { planPeopleRun } from "@/lib/import/people";
import { lower } from "@/lib/vocab";
import { ConfirmButton } from "@/components/form-kit";
import { FormHeader } from "@/components/form-header";
import { Panel, Stat } from "@/components/ui";
import { discardImport, readAsApps, undoImport } from "../actions";
import { ApplyPeople } from "./apply-people";

type Run = { id: string; fileName: string | null; status: string; rows: unknown; decisions: unknown; counts: unknown; undo: unknown; createdAt: Date; appliedAt: Date | null };
type Counts = { people: number; phones: number; emails: number; days: string[]; strangers: number; says: string[] };

/** A staff list or holiday sheet: what it would fill in, and any name that isn't clear. One screen, one button. */
export async function PeopleRun({ run }: { run: Run }) {
  const [today, v] = await Promise.all([getToday(), getVocab()]);
  const days = (list: string[]) => list.map((d) => weekday(new Date(d))).join(" · ");
  if (run.status !== "draft") {
    const c = run.counts as Counts | null;
    return (
      <div>
        <FormHeader in={{ href: "/data", label: "Add data" }} title={run.fileName ?? "People"} sub={run.status === "applied" ? `Applied ${ago(run.appliedAt!, today)}` : run.status === "undone" ? "Undone. Phone numbers and working days are back as they were." : "Discarded. Nothing was changed."}
          right={run.status === "applied" && run.undo ? <ConfirmButton action={undoImport} fields={{ id: run.id }} label="Undo this import" confirm="Undo this import? The phone numbers, emails and working days it filled are taken out again." /> : undefined} />
        {run.status === "applied" && c && (
          <>
            <Numbers c={c} />
            {c.days.length > 0 && <p className="mb-5 text-[14.5px] text-mute">Days covered: {days(c.days)}</p>}
            {c.says.length > 0 && <Notes says={c.says} />}
            <Link href={`/call${c.days[0] ? `?day=${c.days[0]}` : ""}`} className="btn btn-pri">See who to call →</Link>
          </>
        )}
      </div>
    );
  }
  const plan = await planPeopleRun(prisma, run);
  const c: Counts = { people: plan.changes.length, phones: plan.changes.filter((x) => x.phone).length, emails: plan.changes.filter((x) => x.email).length, days: plan.days, strangers: plan.strangers.length, says: plan.notes };
  return (
    <div className="pb-24">
      <FormHeader in={{ href: "/data", label: "Add data" }} title={run.fileName ?? "People"} sub={`Read as a list of people${c.days.length ? " and the days they work" : ""}. Nothing in Atlas has changed yet.`} />
      <Numbers c={c} />
      {c.days.length > 0 && <p className="mb-5 text-[14.5px] text-mute">Days covered: {days(c.days)}. Atlas keeps only working or not working, never the reason.</p>}
      <ApplyPeople id={run.id} people={plan.changes.length} questions={plan.questions.map((q) => ({ raw: q.raw, maybe: q.maybe, answer: q.answer }))}>
        {c.says.length > 0 && <Notes says={c.says} />}
        {plan.changes.length > 0 && (
          <Panel title="What gets filled in" className="mb-5">
            <ul className="max-h-[420px] divide-y divide-line overflow-y-auto text-[14px]">
              {plan.changes.map((p) => (
                <li key={p.id} className="flex flex-wrap gap-x-4 gap-y-1 py-2.5">
                  <span className="w-[200px] flex-none font-medium">{p.name}</span>
                  <span className="min-w-0 flex-1 text-mute">{[p.phone, p.email, p.days.some((d) => d.working) && `Working ${days(p.days.filter((d) => d.working).map((d) => d.day))}`, p.days.some((d) => !d.working) && `Off ${days(p.days.filter((d) => !d.working).map((d) => d.day))}`].filter(Boolean).join(", ")}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {plan.strangers.length > 0 && (
          <details className="panel mb-5 p-5 text-[14px]">
            <summary className="cursor-pointer font-medium">{plural(plan.strangers.length, "person is", "people are")} not in Atlas, and {plan.strangers.length === 1 ? "is" : "are"} left out</summary>
            <p className="mt-2 text-mute">Name someone on an {lower(v.application)} first, then upload this file again: {plan.strangers.slice(0, 200).join(", ")}</p>
          </details>
        )}
      </ApplyPeople>
      <div className="mt-6 flex flex-wrap gap-4 text-[14px]">
        <form action={readAsApps}><input type="hidden" name="id" value={run.id} /><button className="link cursor-pointer">This is a list of {lower(v.applications)}</button></form>
        <form action={discardImport}><input type="hidden" name="id" value={run.id} /><button className="link cursor-pointer">Discard</button></form>
      </div>
    </div>
  );
}

const Numbers = ({ c }: { c: Counts }) => (
  <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Stat label="People updated" value={c.people} />
    <Stat label="New phone numbers" value={c.phones} />
    <Stat label="Days covered" value={c.days.length} />
    <Stat label="Not in Atlas" value={c.strangers} />
  </div>
);

const Notes = ({ says }: { says: string[] }) => (
  <Panel title="Worth checking" className="mb-5">
    <ul className="max-h-[260px] list-disc overflow-y-auto pl-5 text-[14px] text-ink-2">{says.map((s) => <li key={s}>{s}</li>)}</ul>
  </Panel>
);
