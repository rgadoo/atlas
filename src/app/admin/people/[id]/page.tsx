import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { firstParam } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { roleLabel } from "@/lib/vocab";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Check, Field, INPUT } from "@/components/fields";
import { Panel } from "@/components/ui";
import { AddedNote, AdminHeader } from "../../admin-ui";
import { deletePersonAction, savePersonAction } from "../actions";

/** Admin → People → one person (or "new"): name, contact, team, and the apps they are on. */
export default async function AdminPersonPage({ params, searchParams }: PageProps<"/admin/people/[id]">) {
  await connection();
  const { id: idParam } = await params;
  await requireAdmin(`/admin/people/${encodeURIComponent(idParam)}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const sp = await searchParams;
  const back = firstParam(sp.back);

  const [v, teams, person] = await Promise.all([
    getVocab(),
    prisma.team.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    id
      ? prisma.person.findUnique({
          where: { id },
          include: { team: true, assignments: { include: { application: { select: { id: true, code: true, name: true, archivedAt: true } } } } },
        })
      : null,
  ]);
  if (!isNew && !person) notFound();

  return (
    <div className="max-w-[880px]">
      <AdminHeader title={person ? person.fullName : "Add person"} back={{ href: "/admin/people", label: `${v.people} & roles` }} />
      <AddedNote show={firstParam(sp.added) === "1"}>Added {person?.fullName}. Put them on an app from the app&apos;s form.</AddedNote>
      <div className="flex flex-col gap-5">
        <Panel title="Details">
          <ActionForm action={savePersonAction} submit={person ? "Save" : "Add person"} saved="Saved.">
            {person && <input type="hidden" name="id" value={person.id} />}
            {!person && back && <input type="hidden" name="back" value={back} />}
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Field label="Name">
                <input name="fullName" required maxLength={120} defaultValue={person?.fullName} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Job title">
                <input name="jobTitle" maxLength={120} defaultValue={person?.jobTitle ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Email" hint="optional">
                <input name="email" type="email" maxLength={200} defaultValue={person?.email ?? ""} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Team" hint="pick or type a new one">
                <input name="team" list="teams" maxLength={120} defaultValue={person?.team?.name ?? ""} autoComplete="off" className={INPUT} />
                <datalist id="teams">
                  {teams.map((t) => (
                    <option key={t.name} value={t.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Other names" hint="nicknames or spellings a spreadsheet may use, separated by commas" className="col-span-2">
                <input name="aliases" maxLength={400} defaultValue={person?.aliases.join(", ")} autoComplete="off" className={INPUT} />
              </Field>
              {person && (
                <div className="col-span-2">
                  <Check name="inactive" label="No longer here" hint="Left or moved on. They stay on past history and stop appearing as a choice for new roles." defaultChecked={!person.isActive} />
                </div>
              )}
            </div>
          </ActionForm>
        </Panel>

        {person && (
          <Panel title="On these apps" sub="Change who is on an app from that app's form.">
            {person.assignments.length ? (
              <ul className="flex flex-col gap-2 text-[13.5px]">
                {person.assignments.map((a) => (
                  <li key={a.id} className="flex items-center gap-3">
                    <span className="font-mono text-[12.5px] text-code-ink">{a.application.code}</span>
                    <Link href={`/admin/applications/${a.application.id}`} className="link">
                      {a.application.name}
                    </Link>
                    <span className="text-mute">
                      {roleLabel(v, a.role)}
                      {a.isPrimary ? " · main contact" : ""}
                      {a.application.archivedAt ? " · archived" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13.5px] text-mute">Not on any app.</p>
            )}
            {!person.assignments.length && (
              <div className="mt-4">
                <ConfirmButton action={deletePersonAction} fields={{ id: person.id }} label="Remove this person" confirm={`Remove ${person.fullName} from Atlas? This can't be undone.`} />
              </div>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
