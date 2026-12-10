import { notFound } from "next/navigation";
import { getAppDetail } from "@/lib/data";
import { plural, ROLE_LABEL } from "@/lib/format";
import { SETTINGS } from "@/lib/settings";
import { Avatar, Panel } from "@/components/ui";

const KEY_ROLES = ["business_owner", "dev_manager", "principal_architect"] as const;

export default async function AppPeoplePage({ params }: PageProps<"/applications/[code]/people">) {
  const { code } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  const { app } = detail;
  const staff = app.people.filter((p) => ["developer", "dba", "analyst", "other"].includes(p.role));
  const loadFor = (personId: string | null) => (app.lead && personId === app.lead.personId ? app.lead.appCount : null);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Panel title="Owners & leads">
        <div className="-mt-1">
          {KEY_ROLES.map((role) => {
            const people = app.people.filter((p) => p.role === role && !p.open);
            return (
              <div key={role} className="flex items-start gap-4 border-b border-line py-3 last:border-0">
                <span className="w-36 flex-none pt-1 text-[13.5px] text-faint">{ROLE_LABEL[role]}</span>
                <div className="flex flex-1 flex-col gap-2">
                  {people.length === 0 ? (
                    <span className="pt-1 text-[13.5px] text-faint">Not recorded</span>
                  ) : (
                    people.map((p) => (
                      <div key={p.key} className="flex items-center gap-3 text-[14px]">
                        <Avatar name={p.name} initials={p.initials} />
                        {p.name}
                        {p.isPrimary && people.length > 1 && <span className="text-[12.5px] text-accent-ink">primary</span>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="Team" sub={staff.length ? plural(staff.filter((p) => !p.open).length, "person", "people") : undefined}>
        {staff.length === 0 ? (
          <p className="text-[13.5px] text-faint">No developers or other staff recorded yet. A Developers column in your sheet fills this in.</p>
        ) : (
          <div className="-mt-1">
            {staff.map((p) =>
              p.open ? (
                <div key={p.key} className="flex items-center gap-3 border-b border-line py-2.5 text-[14px] text-watch last:border-0">
                  <Avatar name={p.name} initials="+" open /> {p.name} · open position
                </div>
              ) : (
                <div key={p.key} className="flex items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                  <Avatar name={p.name} initials={p.initials} />
                  <span>{p.name}</span>
                  {p.isPrimary && <span className="text-[12.5px] text-accent-ink">lead</span>}
                  {p.role !== "developer" && <span className="text-[12.5px] text-faint">{ROLE_LABEL[p.role]}</span>}
                  {loadFor(p.personId) !== null && (
                    <span className={`ml-auto text-[12.5px] ${loadFor(p.personId)! > SETTINGS.leadOverloadApps ? "text-critical" : "text-mute"}`}>on {plural(loadFor(p.personId)!, "app")}</span>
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
