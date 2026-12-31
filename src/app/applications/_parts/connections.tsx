import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import type { getAppDetail } from "@/lib/data";
import { appHref } from "@/lib/format";
import { ImpactPanel } from "@/components/impact-panel";
import { METHOD } from "@/lib/methods";
import { AddHere, InPlace } from "@/components/in-place";
import { Panel } from "@/components/ui";
import { IntegrationForm, RemoveIntegration } from "@/app/integrations/integration-form";

type Detail = NonNullable<Awaited<ReturnType<typeof getAppDetail>>>;

/** The systems an app exchanges data with, and what stops when it goes down. */
export async function Connections({ detail, title }: { detail: Detail; title: string }) {
  const admin = await isAdmin();
  const { app, integrations } = detail;

  const heading = <h2 className="mb-4 text-[20px] font-semibold tracking-tight">{title}</h2>;
  if (integrations.length === 0 && !admin)
    return (
      <section id="connections" className="scroll-mt-4">
        {heading}
        <p className="rounded-[14px] border border-dashed border-line-2 px-5 py-4 text-[14px] text-mute">
          Nobody has recorded any yet. That doesn&apos;t mean nothing depends on this app.
        </p>
      </section>
    );

  const flows = integrations.map((f) => {
    const out = f.fromApplicationId === app.id;
    const otherApp = out ? f.toApplication : f.fromApplication;
    const other = otherApp?.name ?? (out ? f.toExternal?.name : f.fromExternal?.name) ?? "Unknown";
    return { id: f.id, flow: f, out, other, otherCode: otherApp?.code ?? null, detail: [METHOD[f.method] ?? f.method, f.frequency, f.dataTags.join(", ")].filter(Boolean).join(" · ") };
  });

  const back = appHref(app.code, "/technology");
  return (
    <section id="connections" className="scroll-mt-4">
      {heading}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
      {([["Gets data from", false], ["Sends to", true]] as const).map(([title, out]) => {
        const list = flows.filter((f) => f.out === out);
        return (
          <Panel key={title} title={title} action={out ? <Link className="link" href={`/integrations?focus=${encodeURIComponent(app.code)}`}>See on map →</Link> : undefined}>
            {list.length === 0 ? (
              <p className="text-[13.5px] text-faint">Nobody has recorded any yet.</p>
            ) : (
              <ul className="-mt-1">
                {list.map((f) => {
                  const shown = (
                    <>
                      <div className="text-[14px] font-medium">
                        {f.otherCode ? <Link href={appHref(f.otherCode)} className="hover:text-accent-ink">{f.other}</Link> : f.other}
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-mute">{f.detail}</div>
                      {f.flow.description && <p className="mt-1 text-[13px] whitespace-pre-line text-ink-2">{f.flow.description}</p>}
                    </>
                  );
                  return (
                    <li key={f.id} className="flex border-b border-line py-2.5 last:border-0">
                      {admin ? (
                        <InPlace holds label={`${title} ${f.other}`} form={<><IntegrationForm flow={f.flow} back={back} /><div className="mt-4 border-t border-line pt-3"><RemoveIntegration id={f.id} back={back} /></div></>}>{shown}</InPlace>
                      ) : (
                        <div className="min-w-0 flex-1">{shown}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {admin && <AddHere label={out ? "+ Add where it sends data" : "+ Add where it gets data"} title={out ? `${app.name} sends data to…` : `${app.name} receives data from…`} form={<IntegrationForm {...(out ? { from: app.id } : { to: app.id })} back={back} />} />}
          </Panel>
        );
      })}
        <div id="down" className="scroll-mt-4 lg:col-span-2"><ImpactPanel code={app.code} /></div>
      </div>
    </section>
  );
}
