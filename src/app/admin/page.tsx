import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { lower, roleLabel } from "@/lib/vocab";
import { adminKeyStatus, isAdmin } from "@/lib/admin";
import { MIN_KEY_LENGTH, safeNext, SESSION_HOURS } from "@/lib/admin-token";
import { plural } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { lock } from "./actions";
import { UnlockForm } from "./unlock-form";

const LockIcon = ({ open = false }: { open?: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d={open ? "M5.5 7V5a2.5 2.5 0 0 1 4.9-.7" : "M5.5 7V5a2.5 2.5 0 0 1 5 0v2"} />
  </svg>
);

/** The admin area: forms that change what Atlas knows. Locked until someone enters ATLAS_ADMIN_KEY. */
export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await connection();
  const next = safeNext((await searchParams).next);
  const status = adminKeyStatus();

  if (status !== "ok") return <KeyNotSet short={status === "short"} />;
  if (!(await isAdmin())) {
    return (
      <Centered>
        <div className="flex size-11 items-center justify-center rounded-full bg-raise text-accent-ink">
          <LockIcon />
        </div>
        <h1 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight">Unlock the admin area</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-mute">
          Anyone can look around Atlas. Changing it takes the admin key: ask whoever runs Atlas for it. It stays unlocked in this browser for {SESSION_HOURS} hours.
        </p>
        <UnlockForm next={next} />
      </Centered>
    );
  }
  return <AdminHome />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <section className="panel w-full max-w-[440px] p-8">{children}</section>
    </div>
  );
}

function KeyNotSet({ short }: { short: boolean }) {
  return (
    <Centered>
      <div className="flex size-11 items-center justify-center rounded-full bg-raise text-faint">
        <LockIcon />
      </div>
      <h1 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight">The admin area is off</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-mute">
        {short ? `The admin key is too short. Use at least ${MIN_KEY_LENGTH} characters.` : "No admin key is set, so nobody can change data from the screens."}
      </p>
      <ol className="mt-5 flex list-decimal flex-col gap-2.5 pl-5 text-[13.5px] leading-relaxed text-ink-2">
        <li>
          Make a key: <code className="kbd">openssl rand -base64 24</code>
        </li>
        <li>
          Add it to the <code className="kbd">.env</code> file next to docker-compose.yml as <code className="kbd">ATLAS_ADMIN_KEY=…</code>
        </li>
        <li>
          Restart Atlas: <code className="kbd">docker compose up -d app</code>
        </li>
      </ol>
      <p className="mt-5 text-[13px] text-faint">Give the key to whoever should be able to make changes. Changing it locks everyone out until they get the new one.</p>
    </Centered>
  );
}

async function AdminHome() {
  const [apps, people, integrations, technologies, areas, drafts, suggested, v] = await Promise.all([
    prisma.application.count({ where: { archivedAt: null } }),
    prisma.person.count(),
    prisma.integration.count(),
    prisma.technology.count(),
    prisma.businessArea.count(),
    prisma.changeSet.count({ where: { source: "import", status: "draft" } }),
    prisma.sourceLink.count({ where: { status: "suggested", application: { archivedAt: null } } }),
    getVocab(),
  ]);

  const forms: { href: string; title: string; what: string; count: string }[] = [
    { href: "/admin/applications", title: v.applications, what: `Add one, or change its details, ${lower(v.people)}, ${lower(v.technology)} stack, or archive it.`, count: plural(apps, lower(v.application), lower(v.applications)) },
    { href: "/admin/people", title: `${v.people} & roles`, what: "Everyone on an app, and the open positions waiting to be filled.", count: plural(people, "person", "people") },
    { href: "/admin/technology", title: v.technology, what: "Every technology and version, and the support dates behind the runway.", count: plural(technologies, "technology", "technologies") },
    { href: "/admin/integrations", title: v.integrations, what: "Which apps send data to which, how, and how often.", count: plural(integrations, "flow") },
    { href: "/admin/areas", title: v.businessAreas, what: `The groups ${lower(v.applications)} belong to, their order and colours.`, count: plural(areas, lower(v.businessArea), lower(v.businessAreas)) },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title="Admin"
        sub="Change what Atlas knows. Every change is saved straight away and shows on every screen."
        right={
          <form action={lock}>
            <button className="btn">
              <LockIcon open />
              Lock
            </button>
          </form>
        }
      />

      <section className="mb-8">
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="text-[17px] font-semibold">Forms</h2>
          <span className="text-[13px] text-mute">Each save shows on every page straight away; changes to an app also go in its Field history.</span>
        </div>
        <div className="grid grid-cols-3 gap-4">
          {forms.map((f) => (
            <Link key={f.href} href={f.href} className="panel group flex flex-col p-5 hover:border-line-2 hover:bg-panel-2">
              <div className="flex items-start gap-2">
                <div className="text-[16px] font-semibold group-hover:text-accent-ink">{f.title}</div>
                <span className="ml-auto text-faint group-hover:text-accent-ink" aria-hidden="true">→</span>
              </div>
              <p className="mt-1.5 flex-1 text-[13.5px] leading-snug text-mute">{f.what}</p>
              <div className="mt-4 font-mono text-[12px] text-faint">{f.count}</div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-baseline gap-3">
          <h2 className="text-[17px] font-semibold">More tools</h2>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Tool href="/import" title="Import a spreadsheet" what="Load or reload the app inventory. Every change is shown before it's saved." note={drafts ? `${plural(drafts, "draft")} waiting` : undefined} />
          <Tool href="/sources" title="Review suggested links" what="Confirm which repo, build or scan belongs to which app." note={suggested ? `${suggested} waiting` : undefined} />
          <Tool href="/applications" title="Edit an app's links" what="On any app's Overview: Code & tools → Edit links." />
          <Tool href="/admin/vocabulary" title="Vocabulary" what={`Rename the words on menus and labels, such as ${v.businessArea} or ${roleLabel(v, "business_owner")}.`} />
        </div>
      </section>
    </div>
  );
}

function Tool({ href, title, what, note }: { href: string; title: string; what: string; note?: string }) {
  return (
    <Link href={href} className="panel group flex flex-col p-5 hover:border-line-2 hover:bg-panel-2">
      <div className="flex items-baseline gap-2">
        <div className="text-[15px] font-semibold group-hover:text-accent-ink">{title}</div>
        {note && <span className="ml-auto font-mono text-[12px] text-watch">{note}</span>}
      </div>
      <p className="mt-1.5 text-[13.5px] leading-snug text-mute">{what}</p>
    </Link>
  );
}
