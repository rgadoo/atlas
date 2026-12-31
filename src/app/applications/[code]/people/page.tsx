import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppDetail, getVocab } from "@/lib/data";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { ROLE_MEANS, telHref } from "@/lib/contacts";
import { Contacts } from "../../_parts/contacts";
import { EditRole } from "../../_forms/editors";
import { Names } from "../../_forms/names";
import { appHref, firstParam, plural } from "@/lib/format";
import { SETTINGS } from "@/lib/settings";
import { appTitle } from "@/lib/title";
import { Avatar, Panel } from "@/components/ui";
import { roleLabel } from "@/lib/vocab";

const STAFF_ROLES = ["principal_architect", "developer", "dba", "analyst", "other"] as const;

export const generateMetadata = appTitle((v) => v.people);

export default async function AppPeoplePage({ params, searchParams }: PageProps<"/applications/[code]/people">) {
  const { code } = await params;
  const [detail, v] = await Promise.all([getAppDetail(code), getVocab()]);
  if (!detail) notFound();
  const { app } = detail;
  // An old link to the separate form: turn editing on if needed, then each role is changed right here.
  if (firstParam((await searchParams).edit)) await requireAdmin(appHref(app.code, "/people"));
  const admin = await isAdmin();
  const staff = app.people.filter((p) => (STAFF_ROLES as readonly string[]).includes(p.role));
  const loadFor = (personId: string | null) => (app.lead && personId === app.lead.personId ? app.lead.appCount : null);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <Contacts app={app} v={v} admin={admin} back={appHref(app.code, "/people")} />
      </div>

      <Panel className="lg:col-span-2" title="Who works on it" sub={staff.length ? plural(staff.filter((p) => !p.open).length, "person", "people") : undefined}>
        {admin ? (
          <div className="-mt-1">
            {STAFF_ROLES.map((role) => {
              const people = staff.filter((p) => p.role === role);
              return (
                <div key={role} className="flex items-start gap-4 border-b border-line py-3 last:border-0">
                  <span className="w-28 flex-none pt-1 text-[14px] sm:w-44">{roleLabel(v, role)}<span className="block text-[13px] text-mute">{ROLE_MEANS[role]}</span></span>
                  <div className="flex min-w-0 flex-1"><EditRole appId={app.id} role={role}>{people.length > 0 && <Names people={people} primary="lead" />}</EditRole></div>
                </div>
              );
            })}
          </div>
        ) : staff.length === 0 ? (
          <p className="text-[13.5px] text-faint">No architect, developers or other staff recorded yet.</p>
        ) : (
          <div className="-mt-1">
            {STAFF_ROLES.flatMap((r) => staff.filter((p) => p.role === r)).map((p) =>
              p.open ? (
                <div key={p.key} className="flex items-center gap-3 border-b border-line py-2.5 text-[14px] text-watch last:border-0">
                  <Avatar name={p.name} initials="+" open /> {p.name} · open position
                </div>
              ) : (
                <div key={p.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 text-[14px] last:border-0">
                  <Avatar name={p.name} initials={p.initials} />
                  <Link href={`/people/${p.personId}`} className="hover:text-accent-ink">{p.name}</Link>
                  {p.isPrimary && <span className="text-[12.5px] text-accent-ink">lead</span>}
                  <span className="text-[12.5px] text-faint">{roleLabel(v, p.role)}</span>
                  {p.phone && <a href={telHref(p.phone)} className="link text-[13px] whitespace-nowrap">{p.phone}</a>}
                  {p.email && <a href={`mailto:${p.email}`} className="link text-[13px] break-all">{p.email}</a>}
                  {loadFor(p.personId) !== null && (
                    <span className={`ml-auto text-[12.5px] ${loadFor(p.personId)! > SETTINGS.leadOverloadApps ? "text-watch" : "text-mute"}`}>works on {plural(loadFor(p.personId)!, "app")}{loadFor(p.personId)! > SETTINGS.leadOverloadApps && ", a lot for one person"}</span>
                  )}
                </div>
              ),
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
