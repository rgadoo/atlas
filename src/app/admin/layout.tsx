import { Suspense } from "react";
import { isAdmin } from "@/lib/admin";
import { getVocab } from "@/lib/data";
import { AdminTabs } from "./admin-tabs";

/** Every settings page: the section tabs (once unlocked) above the page. */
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
        { href: "/admin/areas", label: v.businessAreas },
        { href: "/admin/fields", label: "Fields" },
        { href: "/admin/vocabulary", label: "Wording" },
      ]}
    />
  );
}
