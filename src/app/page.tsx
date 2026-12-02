import RegistrationForm from "@/components/RegistrationForm";
import { adminDb } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = adminDb();
  const [settings, topics] = await Promise.all([
    db.from("settings").select("registration_deadline, queue_open").eq("id", 1).single(),
    db.from("topics").select("id, name_en, name_id").eq("active", true).order("sort").order("name_en"),
  ]);
  const deadline = settings.data?.registration_deadline ?? null;
  const closed = settings.data?.queue_open === false || (!!deadline && new Date(deadline) <= new Date());
  return <RegistrationForm topics={topics.data ?? []} deadline={deadline} closed={closed} />;
}
