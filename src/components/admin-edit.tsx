import Link from "next/link";
import { isAdmin } from "@/lib/admin";

/** A button into the form for what a page shows, only while editing is on. */
export async function AdminEditLink({ href, label = "Edit" }: { href: string; label?: string }) {
  if (!(await isAdmin())) return null;
  return (
    <Link href={href} className={`btn whitespace-nowrap ${label.startsWith("+") ? "btn-pri" : ""}`}>
      {label}
    </Link>
  );
}
