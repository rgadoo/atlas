import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getAppDetail } from "@/lib/data";
import { appHref } from "@/lib/format";
import { Panel } from "@/components/ui";

const METHOD: Record<string, string> = { rest_api: "REST API", file: "File", sftp: "SFTP", database_link: "DB link", message_queue: "Queue", other: "Other" };

export default async function AppIntegrationsPage({ params }: PageProps<"/applications/[code]/integrations">) {
  const { code } = await params;
  const [detail, admin] = await Promise.all([getAppDetail(code), isAdmin()]);
  if (!detail) notFound();
  const { app, integrations } = detail;

  if (integrations.length === 0)
    return (
      <section className="rounded-[14px] border border-dashed border-line-2 px-6 py-10 text-center">
        <h2 className="text-[16px] font-semibold">No integrations recorded</h2>
        <p className="mx-auto mt-2 max-w-[460px] text-[13.5px] leading-relaxed text-mute">
          The systems this app sends data to or receives data from will show here, with how and how often.
        </p>
      </section>
    );

  const flows = integrations.map((f) => {
    const out = f.fromApplicationId === app.id;
    const otherApp = out ? f.toApplication : f.fromApplication;
    const other = otherApp?.name ?? (out ? f.toExternal?.name : f.fromExternal?.name) ?? "Unknown";
    return { id: f.id, out, other, otherCode: otherApp?.code ?? null, detail: [METHOD[f.method] ?? f.method, f.frequency, f.dataTags.join(", ")].filter(Boolean).join(" · ") };
  });

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {([["Receives from", false], ["Sends to", true]] as const).map(([title, out]) => {
        const list = flows.filter((f) => f.out === out);
        return (
          <Panel key={title} title={title} action={out ? <Link className="link" href={`/integrations?focus=${encodeURIComponent(app.code)}`}>See on map →</Link> : undefined}>
            {list.length === 0 ? (
              <p className="text-[13.5px] text-faint">Nothing recorded.</p>
            ) : (
              <ul className="-mt-1">
                {list.map((f) => (
                  <li key={f.id} className="border-b border-line py-2.5 last:border-0">
                    {admin && <Link className="link float-right ml-3 text-[13px]" href={`/integrations/${f.id}?back=${encodeURIComponent(appHref(app.code, "/integrations"))}`}>Edit</Link>}
                    <div className="text-[14px] font-medium">
                      {f.otherCode ? <Link href={appHref(f.otherCode)} className="hover:text-accent-ink">{f.other}</Link> : f.other}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-mute">{f.detail}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
