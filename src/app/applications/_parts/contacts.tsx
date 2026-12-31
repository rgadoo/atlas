import Link from "next/link";
import type { ReactNode } from "react";
import { callOrder, CONTACT_ROLES, pair, ROLE_MEANS, standIn, telHref } from "@/lib/contacts";
import { coverOn, type Working } from "@/lib/cover";
import { getToday, getWorking } from "@/lib/data";
import { calendarDay } from "@/lib/scoring";
import type { AppSummary, PersonOnApp } from "@/lib/portfolio";
import { outage } from "@/lib/outage";
import { appHref, plural } from "@/lib/format";
import { roleLabel, type Vocab } from "@/lib/vocab";
import { Panel } from "@/components/ui";
import { EditRole } from "../_forms/editors";

/** Who decides, who builds, who fixes it, who looks after its data, and who stands in for each of them. */
export async function Contacts({ app, v, admin, back, action, developers }: { app: AppSummary; v: Vocab; admin: boolean; back: string; action?: ReactNode; /** Lists the developers too, where no team list follows. */ developers?: boolean }) {
  const nobody = !admin && !app.people.some((p) => (CONTACT_ROLES as readonly string[]).includes(p.role));
  const [hit, today] = await Promise.all([outage(app.code), getToday()]);
  const working = await getWorking(calendarDay(today).toISOString().slice(0, 10));
  const others = new Set([...(hit?.receives ?? []), ...(hit?.sends ?? [])].map((x) => x.key)).size;
  return (
    <Panel title="Who to contact" action={action}>
      <IfItBreaks app={app} admin={admin} back={back} others={others} working={working} />
      {nobody ? (
        <p className="text-[14px] text-mute">No owner or support person is named yet.</p>
      ) : (
        <div className="-mb-1">
          <div className="hidden grid-cols-[210px_minmax(0,1fr)] gap-x-6 border-b border-line pb-2 text-[13px] text-mute sm:grid" aria-hidden="true">
            <span />
            {/* The pencil at the end of each row takes its width from both columns. */}
            <div className={`grid grid-cols-2 gap-x-6 ${admin ? "pr-9" : ""}`}>
              <span>Main person</span>
              <span>Backup</span>
            </div>
          </div>
          {CONTACT_ROLES.map((role) => {
            const { main, backups } = pair(app.people, role);
            const label = roleLabel(v, role);
            return (
              <div key={role} className="grid grid-cols-1 gap-x-6 gap-y-2 border-b border-line py-3 last:border-0 sm:grid-cols-[210px_minmax(0,1fr)]" role="group" aria-label={label}>
                <div>
                  <h3 className="text-[14.5px] font-semibold">{label}</h3>
                  <p className="text-[13px] text-mute">{ROLE_MEANS[role]}</p>
                </div>
                <div className="flex min-w-0">
                  {main || admin ? (
                    <EditRole appId={app.id} role={role}>
                      {main && (
                        <div className="grid w-full grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                          <Someone p={main} />
                          <div className="flex min-w-0 flex-col gap-2">
                            {backups.length ? backups.map((p) => <Someone key={p.key} p={p} backup />) : <span className="text-[14px] text-mute">No backup named</span>}
                          </div>
                        </div>
                      )}
                    </EditRole>
                  ) : (
                    <span className="text-[14px] text-mute">Nobody named</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {developers && <Developers app={app} v={v} />}
    </Panel>
  );
}

/** Everyone who writes the code, the lead first. They are a team, not a main person and a backup, so they get no columns. */
function Developers({ app, v }: { app: AppSummary; v: Vocab }) {
  const label = roleLabel(v, "developer");
  const team = app.people.filter((p) => p.role === "developer").sort((a, b) => Number(a.open) - Number(b.open) || Number(b.isPrimary) - Number(a.isPrimary));
  return (
    <div className="mt-1 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line pt-3 sm:grid-cols-[210px_minmax(0,1fr)]" role="group" aria-label={label}>
      <div>
        <h3 className="text-[14.5px] font-semibold">{label}</h3>
        <p className="text-[13px] text-mute">{ROLE_MEANS.developer}</p>
      </div>
      {team.length ? (
        <div className="flex flex-wrap gap-x-10 gap-y-2.5">{team.map((p) => <Someone key={p.key} p={p} lead={p.isPrimary && !p.open} />)}</div>
      ) : (
        <span className="text-[14px] text-mute">Nobody named</span>
      )}
    </div>
  );
}

function Someone({ p, backup, lead }: { p: PersonOnApp; backup?: boolean; lead?: boolean }) {
  return (
    <div className="min-w-0 text-[14.5px]">
      {/* The column heading isn't there on a phone. */}
      {backup && <span className="mr-1.5 text-[13px] text-mute sm:sr-only">Backup:</span>}
      {p.open ? <span className="text-watch">Open position: {p.name}</span> : <Link href={`/people/${p.personId}`} className="font-medium hover:text-accent-ink">{p.name}</Link>}
      {lead && <span className="ml-1.5 text-[13px] text-mute">lead</span>}
      {p.left && <span className="ml-1.5 text-[13px] text-watch">no longer here</span>}
      {(p.phone || p.email) && (
        <span className="flex flex-wrap gap-x-3 text-[13.5px]">
          {p.phone && <a href={telHref(p.phone)} className="link whitespace-nowrap">{p.phone}</a>}
          {p.email && <a href={`mailto:${p.email}`} className="link break-all">{p.email}</a>}
        </span>
      )}
    </div>
  );
}

function IfItBreaks({ app, admin, back, others, working }: { app: AppSummary; admin: boolean; back: string; others: number; working: Working }) {
  const cover = coverOn(app.people, working);
  const away = cover.state === "working" && callOrder(app.people)[0]?.personId !== cover.first?.personId ? callOrder(app.people)[0] : undefined;
  const { first, next: second } = cover;
  if (!first) return null;
  // Somebody else to try is not the same as a backup, and the reports count only a backup.
  const backup = cover.state === "usual" ? standIn(app.people)?.backups[0] : undefined;
  const then = backup ?? second;
  const reach = (p: PersonOnApp) =>
    p.phone ? <a href={telHref(p.phone)} className="link whitespace-nowrap">{p.phone}</a>
    : p.email ? <a href={`mailto:${p.email}`} className="link break-all">{p.email}</a>
    : admin ? <Link className="link" href={`/people/${p.personId}?edit=1&back=${encodeURIComponent(back)}`}>add a phone or email</Link>
    : "no phone or email recorded";
  return (
    <p className="mb-4 rounded-[10px] bg-well px-4 py-3 text-[15px]">
      <b className="font-semibold">If it breaks,</b> call <Link href={`/people/${first.personId}`} className="font-semibold hover:text-accent-ink">{first.name}</Link>, {reach(first)}.{" "}
      {away && <>{away.name} is not working today. </>}
      {cover.state === "nobody" && <span className="text-watch">Everyone named here is off today. </span>}
      {then ? <>{backup ? "If they are away:" : cover.state === "usual" ? "No backup is named. Next, try" : "Next, try"} <Link href={`/people/${then.personId}`} className="font-semibold hover:text-accent-ink">{then.name}</Link>, {reach(then)}{cover.check && then === second ? " (not on the holiday sheet, so check first)" : ""}.</> : <span className="text-mute">Nobody else to try is named.</span>}
      {others > 0 && <> <Link className="link" href={`${appHref(app.code, "/technology")}#down`}>{plural(others, "other system")} {others === 1 ? "is" : "are"} affected →</Link></>}
    </p>
  );
}
