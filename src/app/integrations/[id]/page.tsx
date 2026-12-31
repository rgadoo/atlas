import { pageTitle } from "@/lib/title";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { firstParam } from "@/lib/format";
import { uuid } from "@/lib/forms/common";
import { Fresh } from "@/components/fresh";
import { Panel } from "@/components/ui";
import { FormHeader } from "@/components/form-header";
import { appHref } from "@/lib/format";
import { safePath } from "@/lib/admin-token";
import { getIntegrationChoices, IntegrationForm, RemoveIntegration } from "../integration-form";

export const generateMetadata = pageTitle((v) => v.integrations);

/** One flow of data between two systems (or "new", optionally starting from ?app=<id>). Saving returns to where it was opened from. */
export default async function AdminIntegrationPage({ params, searchParams }: PageProps<"/integrations/[id]">) {
  await connection();
  const { id: idParam } = await params;
  const sp = await searchParams;
  const askedBack = safePath(firstParam(sp.back));
  const askedApp = uuid(firstParam(sp.app));
  const keep = new URLSearchParams({ ...(askedApp ? { app: askedApp } : {}), ...(askedBack ? { back: askedBack } : {}) });
  await requireAdmin(`/integrations/${encodeURIComponent(idParam)}${keep.size ? `?${keep}` : ""}`);
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const startApp = askedApp;

  const [v, { apps }, flow] = await Promise.all([
    getVocab(),
    getIntegrationChoices(),
    id ? prisma.integration.findUnique({ where: { id }, include: { ownerTeam: true, fromApplication: true, toApplication: true } }) : null,
  ]);
  if (!isNew && !flow) notFound();

  const start = apps.find((a) => a.id === startApp);
  const back = askedBack ?? (start ? appHref(start.code!, "/technology") : "/integrations");
  const section = [back.startsWith("/applications/") ? (start?.name ?? apps.find((a) => appHref(a.code!, "/technology") === back)?.name) : null, v.integrations].filter(Boolean).join(" · ");

  return (
    <div className="max-w-[980px]">
      <FormHeader in={{ href: back, label: section }} title={flow ? "Edit integration" : "Add an integration"} sub="One hop of data, from the system that sends it to the one that receives it." />
      <div className="flex flex-col gap-5">
        <Panel>
          <Fresh><IntegrationForm flow={flow} from={startApp ?? undefined} back={back} /></Fresh>
        </Panel>
        {flow && (
          <Panel title="Remove">
            <RemoveIntegration id={flow.id} back={back} />
          </Panel>
        )}
      </div>
    </div>
  );
}
