import Link from "next/link";
import type { Viewer } from "@/lib/auth";

export default function StaffNav({ viewer, active }: { viewer: Viewer; active: "schedule" | "all" | "admin" }) {
  const tab = (key: typeof active, href: string, label: string) => (
    <Link
      href={href}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
        active === key ? "bg-ink text-surface" : "text-muted hover:bg-line/50 hover:text-ink"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <nav className="flex flex-wrap gap-1">
        {viewer.instructor && tab("schedule", "/instructor", "My schedule")}
        {tab("all", "/instructor?view=all", "All applicants")}
        {viewer.isAdmin && tab("admin", "/admin", "Admin")}
      </nav>
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="hidden sm:inline">{viewer.instructor?.name ?? viewer.email}</span>
        <form action="/auth/signout" method="post">
          <button className="btn-small" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
