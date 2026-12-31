import { pageTitle } from "@/lib/title";
import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { getVocab } from "@/lib/data";
import { lower, roleLabel } from "@/lib/vocab";
import { adminKeyStatus, behindProxy, isAdmin } from "@/lib/admin";
import { MIN_KEY_LENGTH, MIN_SHARED_KEY_LENGTH, safeNext, SESSION_HOURS } from "@/lib/admin-token";
import { plural } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { UnlockForm } from "./unlock-form";

const LockIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </svg>
);

export const generateMetadata = pageTitle("Settings");

/** Where editing is turned on with ATLAS_ADMIN_KEY, then the settings that shape every page. */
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
        <h1 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight">Turn on editing</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-mute">
          Anyone can look around Atlas. Changing it takes the editing key: ask whoever runs Atlas for it. Editing stays on in this browser for {SESSION_HOURS} hours, and you go back to where you were.
        </p>
        <Fresh><UnlockForm next={next} /></Fresh>
      </Centered>
    );
  }
  return <SettingsHome />;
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
      <h1 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight">Editing isn’t set up yet</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-mute">
        {short ? `The editing key is too short. Use at least ${behindProxy() ? MIN_SHARED_KEY_LENGTH : MIN_KEY_LENGTH} characters.` : "No editing key is set, so nobody can change data from the screens."}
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

async function SettingsHome() {
  const [areas, v, fields] = await Promise.all([prisma.businessArea.count(), getVocab(), prisma.customField.count({ where: { archivedAt: null } })]);
  const pages = [
    { href: "/admin/areas", title: v.businessAreas, what: `The groups ${lower(v.applications)} belong to, their order and colors.`, count: plural(areas, lower(v.businessArea), lower(v.businessAreas)) },
    { href: "/admin/fields", title: "Fields", what: `Something new to record about every ${lower(v.application)}. Add it here and it works in filters, reports and uploads.`, count: plural(fields, "added field") },
    { href: "/admin/vocabulary", title: "Wording", what: `The words on menus and labels, such as ${v.businessArea} or ${roleLabel(v, "business_owner")}.`, count: "" },
  ];
  return (
    <div>
      <PageHeader eyebrow="Settings" title="How Atlas is set up" sub={`${v.applications}, ${lower(v.people)}, ${lower(v.technology)} and ${lower(v.integrations)} are changed on their own pages while editing is on.`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {pages.map((f) => (
          <Link key={f.href} href={f.href} className="panel group flex flex-col p-5 hover:border-line-2 hover:bg-panel-2">
            <div className="text-[16px] font-semibold group-hover:text-accent-ink">{f.title}</div>
            <p className="mt-1.5 flex-1 text-[14px] leading-snug text-mute">{f.what}</p>
            {f.count && <div className="mt-4 text-[13px] text-faint">{f.count}</div>}
          </Link>
        ))}
      </div>
    </div>
  );
}
