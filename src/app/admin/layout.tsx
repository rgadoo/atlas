import { Suspense } from "react";
import { isAdmin } from "@/lib/admin";
import { getVocab } from "@/lib/data";
import { AdminTabs } from "./admin-tabs";

/** Every admin page: the section tabs (once unlocked) above the page. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <Suspense fallback={null}>
        <AdminNav />
      </Suspense>
      {children}
    </>
  );
}

async function AdminNav() {
  const [admin, v] = await Promise.all([isAdmin(), getVocab()]);
  if (!admin) return null;
  return (
    <AdminTabs
      items={[
        { href: "/admin", label: "Overview" },
        { href: "/admin/applications", label: v.applications },
        { href: "/admin/people", label: `${v.people} & roles` },
        { href: "/admin/technology", label: v.technology },
        { href: "/admin/integrations", label: v.integrations },
        { href: "/admin/areas", label: v.businessAreas },
        { href: "/admin/vocabulary", label: "Vocabulary" },
      ]}
    />
  );
}
