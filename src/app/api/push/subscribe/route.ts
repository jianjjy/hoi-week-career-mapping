import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { TOKEN_RE } from "@/lib/ticket";

type Body = { token?: string; subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };

/** Saves this phone's push subscription for a ticket, so "Call next" can notify it. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const token = String(body.token ?? "");
  const endpoint = String(body.subscription?.endpoint ?? "");
  const p256dh = String(body.subscription?.keys?.p256dh ?? "");
  const auth = String(body.subscription?.keys?.auth ?? "");
  if (!TOKEN_RE.test(token) || !endpoint.startsWith("https://") || !p256dh || !auth || endpoint.length > 1000) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const db = adminDb();
  const { data: a } = await db.from("applicants").select("id").eq("ticket_token", token).maybeSingle();
  if (!a) return NextResponse.json({ ok: false }, { status: 404 });
  const { error } = await db
    .from("push_subscriptions")
    .upsert({ applicant_id: a.id, endpoint, p256dh, auth }, { onConflict: "endpoint" });
  if (error) {
    console.error("subscribe", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
