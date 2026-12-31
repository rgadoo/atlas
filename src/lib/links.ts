/**
 * Setting an app's repository, build pipeline and security scan by hand (Code & tools on an app's page).
 * Kept apart from the server action so tests can run it against a scratch database.
 */
import type { Db } from "@/lib/db";
import { screenChange } from "@/lib/changes";
import { MOVED } from "@/lib/forms/common";
import { primaryLink, repoName, repoRef } from "@/lib/format";

export const LINK_KINDS = [
  { field: "repository", kind: "repository", source: "github", sourceName: "GitHub", label: "Repository" },
  { field: "pipeline", kind: "pipeline", source: "jenkins", sourceName: "Jenkins", label: "Build pipeline" },
  { field: "security", kind: "security_profile", source: "veracode", sourceName: "Veracode", label: "Security scan" },
] as const;

export type LinkField = (typeof LINK_KINDS)[number]["field"];
export type LinkValues = Record<LinkField, string>;

/** What the form shows for each kind: the primary link, a repository as "org/repo" when the org is known. */
export function shownLinks(links: { linkKind: string; status: string; isPrimary: boolean; updatedAt: Date; externalRef: string; dataSource: { settings: unknown } }[]): LinkValues {
  const shown = (kind: string) => {
    const l = primaryLink(links, kind);
    if (!l) return "";
    return kind === "repository" ? repoName(l.externalRef, l.dataSource.settings) : l.externalRef;
  };
  return { repository: shown("repository"), pipeline: shown("pipeline"), security: shown("security_profile") };
}

/**
 * Saves the links given; a kind left out is not touched. A box left as it was shown is not touched, whatever it holds, so links that came from
 * an import or a connector never block saving the others. An empty box unlinks that kind; a new value
 * replaces the old link, which is kept as rejected so connectors don't suggest it again.
 */
export async function applyLinks(db: Db, appId: string, values: Partial<LinkValues>, was: Partial<LinkValues> = {}): Promise<{ error: string } | { changes: string[] }> {
  const app = /^[0-9a-f-]{36}$/i.test(appId) ? await db.application.findUnique({ where: { id: appId }, select: { id: true, archivedAt: true } }) : null;
  if (!app || app.archivedAt) return { error: "This app no longer exists." };

  const before = shownLinks(await db.sourceLink.findMany({ where: { applicationId: app.id, status: "linked" }, include: { dataSource: true } }));
  // undefined: leave as it is; null: unlink; a string: link to this.
  const wanted: Partial<Record<LinkField, string | null>> = {};
  for (const k of LINK_KINDS) {
    if (values[k.field] === undefined) continue;
    const raw = values[k.field]!.trim();
    if (raw === before[k.field]) continue;
    if (was[k.field] !== undefined && was[k.field] !== before[k.field]) return { error: MOVED };
    if (raw.length > 200) return { error: `${k.label} is too long (200 characters at most).` };
    if (/[\u0000-\u001f\u007f]/.test(raw)) return { error: `${k.label} has characters that can't be saved.` };
    if (!raw) wanted[k.field] = null;
    else if (k.kind === "repository") {
      const ref = repoRef(raw);
      if (!ref) return { error: "Repository should look like org/repo or a github.com link." };
      wanted[k.field] = ref;
    } else wanted[k.field] = raw;
  }

  const changes: string[] = [];
  await screenChange(db, [app.id], async (tx) => {
    for (const k of LINK_KINDS) {
      const ref = wanted[k.field];
      if (ref === undefined) continue;
      const linked = await tx.sourceLink.findMany({ where: { applicationId: app.id, linkKind: k.kind, status: "linked" }, include: { dataSource: true } });
      if (ref === null) {
        if (!linked.length) continue;
        await tx.sourceLink.updateMany({ where: { applicationId: app.id, linkKind: k.kind, status: "linked" }, data: { status: "rejected", isPrimary: false } });
        changes.push(`${k.label} removed`);
        continue;
      }
      // Already the one link of this kind, perhaps written another way ("repo" with a known org, or a URL).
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
      await tx.activity.create({ data: { applicationId: app.id, kind: "link", summary: `Links updated · ${changes.join(" · ")}`, actor: "Screen edit" } });
  });
  return { changes };
}
