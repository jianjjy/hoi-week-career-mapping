import "server-only";
import * as webpush from "web-push";
import { adminDb } from "./supabase/admin";

type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

/** VAPID keys live in the settings row. They are created once, on first use, so there is nothing to set up. */
export async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  const db = adminDb();
  const { data } = await db.from("settings").select("vapid_public, vapid_private").eq("id", 1).single();
  if (data?.vapid_public && data?.vapid_private) {
    cached = { publicKey: data.vapid_public, privateKey: data.vapid_private };
    return cached;
  }
  const fresh = webpush.generateVAPIDKeys();
  // Only fill the keys if nobody else did it at the same moment.
  await db
    .from("settings")
    .update({ vapid_public: fresh.publicKey, vapid_private: fresh.privateKey })
    .eq("id", 1)
    .is("vapid_public", null);
  const { data: again } = await db.from("settings").select("vapid_public, vapid_private").eq("id", 1).single();
  cached = { publicKey: again!.vapid_public!, privateKey: again!.vapid_private! };
  return cached;
}

export type PushPayload = { title: string; body: string; url: string; tag?: string; urgent?: boolean };

/** Sends a notification to every device an applicant turned notifications on for. Never throws. */
export async function notifyApplicant(applicantId: string, payload: PushPayload) {
  try {
    const db = adminDb();
    const { data: subs } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("applicant_id", applicantId);
    if (!subs?.length) return 0;
    const keys = await vapidKeys();
    const site = process.env.NEXT_PUBLIC_SITE_URL || "https://example.com";
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(payload),
            {
              vapidDetails: { subject: site.startsWith("http") ? site : `https://${site}`, ...keys },
              TTL: 60 * 30,
              urgency: "high",
            },
          );
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // The browser threw the subscription away: forget it.
          if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
          else console.error("push failed", status, (err as Error).message);
        }
      }),
    );
    return sent;
  } catch (err) {
    console.error("notifyApplicant", err);
    return 0;
  }
}
