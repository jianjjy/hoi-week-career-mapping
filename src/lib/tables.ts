import type { SupabaseClient } from "@supabase/supabase-js";
import type { Day } from "./slots";

/** Physical tables in the career mapping area (Meja 1-4). The admin assigns an instructor to each, per day. */
export const TABLE_COUNT = 4;
export const TABLE_NUMBERS = Array.from({ length: TABLE_COUNT }, (_, i) => i + 1);
export const tableName = (n: number) => `Meja ${n}`;

export type TableRow = { day: Day; table_no: number; instructor_id: string | null };

/** "Meja 2" for the instructor on that day, else their free-text desk, else their name. */
export async function placeOf(db: SupabaseClient, instructorId: string, day: Day | null, withName = true) {
  const [t, inst] = await Promise.all([
    day
      ? db.from("event_tables").select("table_no").eq("instructor_id", instructorId).eq("day", day).maybeSingle()
      : Promise.resolve({ data: null }),
    db.from("instructors").select("name, desk").eq("id", instructorId).maybeSingle(),
  ]);
  const n = (t.data as { table_no: number } | null)?.table_no;
  if (n) return tableName(n);
  const i = inst.data as { name: string; desk: string | null } | null;
  return i?.desk?.trim() || (withName ? i?.name : "") || "";
}
