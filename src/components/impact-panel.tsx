import Link from "next/link";
import { appHref } from "@/lib/format";
import { telHref, tierText } from "@/lib/contacts";
import { outage, type Hit } from "@/lib/outage";
import { Panel } from "./ui";

/** "If this goes down": who stops getting data, who can no longer send it, and who to call about each. */
export async function ImpactPanel({ code, className = "" }: { code: string; className?: string }) {
  const found = await outage(code);
  if (!found) return null;
  const { app, receives, sends } = found;
  if (!receives.length && !sends.length)
    return (
      <Panel title={`If ${app.name} goes down`} className={className}>
        <p className="text-[14px] text-mute">Nobody has recorded a system that sends data to it or gets data from it. That can also mean it hasn&apos;t been written down yet.</p>
      </Panel>
    );
  return (
    <Panel title={`If ${app.name} goes down`} className={className} action={<a className="link" href={`/integrations/export?down=${encodeURIComponent(app.code)}`} download>Download</a>}>
      <p className="-mt-2 mb-4 text-[14px] text-mute">Going by the connections recorded here. Live connections stop at once, so they come first.</p>
      <div className="grid grid-cols-1 gap-x-10 gap-y-6 xl:grid-cols-2">
        <Side title="Stop getting data from it" list={receives} empty="Nobody has recorded a system that gets data from it." />
        <Side title="Can no longer send to it" list={sends} empty="Nobody has recorded a system that sends data to it." />
      </div>
    </Panel>
  );
}

function Side({ title, list, empty }: { title: string; list: Hit[]; empty: string }) {
  return (
    <section>
      <h3 className="mb-1 text-[15px] font-semibold">{title} {list.length > 0 && <span className="font-normal text-faint">{list.length}</span>}</h3>
      {list.length === 0 && <p className="text-[14px] text-mute">{empty}</p>}
      <ul>
        {list.map((x) => (
          <li key={x.key} className="border-b border-line py-2.5 text-[14px] last:border-0">
            <div className="flex flex-wrap items-baseline gap-x-3">
              {x.code ? <Link href={appHref(x.code)} className="font-medium hover:text-accent-ink">{x.name}</Link> : <span className="font-medium">{x.name}</span>}
              <span className="text-[13px] text-mute">{x.code ? tierText(x.tier) : "outside system"}</span>
              {x.contact && <span className="ml-auto text-[13px] text-mute">Ask <Link href={`/people/${x.contact.personId}`} className="link">{x.contact.name}</Link>{x.contact.phone && <>, <a href={telHref(x.contact.phone)} className="link whitespace-nowrap">{x.contact.phone}</a></>}</span>}
            </div>
            <div className={`text-[13px] ${x.live ? "text-critical" : "text-mute"}`}>{x.how}{x.through ? `, through ${x.through}` : ""}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
