"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { repoName } from "@/lib/format";

/** After a failed save, `values` holds what was typed so the form can show it again. */
export type LinksState = { error: string | null; saved: boolean; values?: Record<string, string> };

const KINDS = [
  { field: "repository", kind: "repository", source: "github", sourceName: "GitHub", label: "Repository" },
  { field: "pipeline", kind: "pipeline", source: "jenkins", sourceName: "Jenkins", label: "Build pipeline" },
  { field: "security", kind: "security_profile", source: "veracode", sourceName: "Veracode", label: "Security scan" },
] as const;

/** "https://github.com/org/repo.git" or "org/repo" → "org/repo"; null if it is neither. */
function repoRef(input: string): string | null {
  const s = input.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s) ? s : null;
}

/**
 * Sets an app's repository, build pipeline and security scan by hand.
 * An empty box unlinks that kind; a new value replaces the old link, which is kept as rejected
 * so the connectors don't suggest it again.
 */
export async function saveLinks(_: LinksState, formData: FormData): Promise<LinksState> {
  const values = Object.fromEntries(["repository", "pipeline", "security"].map((n) => [n, String(formData.get(n) ?? "").slice(0, 500)]));
  const appId = String(formData.get("appId") ?? "");
  const app = /^[0-9a-f-]{36}$/i.test(appId) ? await prisma.application.findUnique({ where: { id: appId }, select: { id: true, archivedAt: true } }) : null;
  if (!app || app.archivedAt) return { error: "This app no longer exists.", saved: false, values };

  const wanted: Record<string, string | null> = {};
  for (const k of KINDS) {
    const raw = String(formData.get(k.field) ?? "").trim();
    if (raw.length > 200) return { error: `${k.label} is too long (200 characters at most).`, saved: false, values };
    if (/[\u0000-\u001f]/.test(raw)) return { error: `${k.label} has characters that can't be saved.`, saved: false, values };
    if (!raw) wanted[k.kind] = null;
    else if (k.kind === "repository") {
      const ref = repoRef(raw);
      if (!ref) return { error: "Repository should look like org/repo or a github.com link.", saved: false, values };
      wanted[k.kind] = ref;
    } else wanted[k.kind] = raw;
  }

  const changes: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const k of KINDS) {
      const ref = wanted[k.kind];
      const linked = await tx.sourceLink.findMany({ where: { applicationId: app.id, linkKind: k.kind, status: "linked" }, include: { dataSource: true } });
      if (ref === null) {
        if (!linked.length) continue;
        await tx.sourceLink.updateMany({ where: { applicationId: app.id, linkKind: k.kind, status: "linked" }, data: { status: "rejected", isPrimary: false } });
        changes.push(`${k.label} removed`);
        continue;
      }
      // Unchanged, including a bare repo name that the form showed with its org ("repo" → "org/repo").
      const same = (l: (typeof linked)[number]) => l.externalRef === ref || (k.kind === "repository" && repoName(l.externalRef, l.dataSource.settings) === ref);
      if (linked.length === 1 && same(linked[0]!)) continue;
      const source = await tx.dataSource.upsert({ where: { kind: k.source }, update: {}, create: { kind: k.source, name: k.sourceName } });
      await tx.sourceLink.updateMany({
        where: { applicationId: app.id, linkKind: k.kind, status: "linked", NOT: { dataSourceId: source.id, externalRef: ref } },
        data: { status: "rejected", isPrimary: false },
      });
      await tx.sourceLink.upsert({
        where: { dataSourceId_linkKind_externalRef_applicationId: { dataSourceId: source.id, linkKind: k.kind, externalRef: ref, applicationId: app.id } },
        update: { status: "linked", isPrimary: true },
        create: { dataSourceId: source.id, linkKind: k.kind, externalRef: ref, applicationId: app.id, status: "linked", isPrimary: true },
      });
      changes.push(`${k.label}: ${ref}`);
    }
    if (changes.length)
      await tx.activity.create({ data: { applicationId: app.id, kind: "link", summary: `Links updated · ${changes.join(" · ")}`, actor: "Manual edit" } });
  });

  // A link changes this app's signals, score and Health tab everywhere.
  if (changes.length) revalidatePath("/", "layout");
  return { error: null, saved: true };
}
