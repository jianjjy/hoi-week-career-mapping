import type { Metadata, Viewport } from "next";
import TicketView from "@/components/TicketView";
import { vapidKeys } from "@/lib/push";
import { getTicket, TOKEN_RE } from "@/lib/ticket";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Nomor antreanmu · HOI Week 2026",
    // Lets iPhone users add this ticket to the home screen, which iOS needs for notifications.
    manifest: TOKEN_RE.test(token) ? `/ticket/${token}/manifest.webmanifest` : undefined,
    appleWebApp: { capable: true, title: "HOI Antrean", statusBarStyle: "default" },
    icons: { apple: "/apple-touch-icon.png" },
    robots: { index: false },
  };
}

export const viewport: Viewport = { themeColor: "#1800ad" };

export default async function TicketPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ticket = await getTicket(token);
  // If push setup fails, the ticket still works: the page just rings while open.
  const publicKey = ticket ? await vapidKeys().then((k) => k.publicKey).catch(() => "") : "";
  return <TicketView token={token} initial={ticket} vapidPublicKey={publicKey} />;
}
