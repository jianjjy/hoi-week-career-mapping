import type { Metadata, Viewport } from "next";
import TicketView from "@/components/TicketView";
import { vapidKeys } from "@/lib/push";
import { getTicket, TOKEN_RE } from "@/lib/ticket";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Your queue number · HoI Week",
    // Lets iPhone users add this ticket to the home screen, which iOS needs for notifications.
    manifest: TOKEN_RE.test(token) ? `/ticket/${token}/manifest.webmanifest` : undefined,
    appleWebApp: { capable: true, title: "HoI Queue", statusBarStyle: "default" },
    icons: { apple: "/apple-touch-icon.png" },
    robots: { index: false },
  };
}

export const viewport: Viewport = { themeColor: "#d9480f" };

export default async function TicketPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ticket = await getTicket(token);
  const publicKey = ticket ? (await vapidKeys()).publicKey : "";
  return <TicketView token={token} initial={ticket} vapidPublicKey={publicKey} />;
}
