import "server-only";
import { redirect } from "next/navigation";
import { adminDb } from "./supabase/admin";
import { authClient } from "./supabase/server";

export type Viewer = {
  email: string;
  isAdmin: boolean;
  instructor: { id: string; name: string; topic_id: string } | null;
};

/** Emails in ADMIN_EMAILS (comma separated) are always admins, so the first admin needs no SQL. */
function envAdmins() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Looks up what an email is allowed to do. Returns null when it is on no list. */
export async function accessFor(rawEmail: string): Promise<Viewer | null> {
  const email = rawEmail.trim().toLowerCase();
  const db = adminDb();
  const [admin, instructor] = await Promise.all([
    db.from("admins").select("email").eq("email", email).maybeSingle(),
    db.from("instructors").select("id, name, topic_id, active").eq("email", email).maybeSingle(),
  ]);
  const isAdmin = !!admin.data || envAdmins().includes(email);
  const inst = instructor.data && instructor.data.active ? instructor.data : null;
  if (!isAdmin && !inst) return null;
  return {
    email,
    isAdmin,
    instructor: inst ? { id: inst.id, name: inst.name, topic_id: inst.topic_id } : null,
  };
}

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return null;
  return accessFor(data.user.email);
}

/** Instructors and admins can view applicants. */
export async function requireStaff(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireStaff();
  if (!viewer.isAdmin) redirect("/instructor");
  return viewer;
}
