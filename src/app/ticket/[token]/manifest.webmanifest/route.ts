import { NextResponse } from "next/server";
import { TOKEN_RE } from "@/lib/ticket";

// Per-ticket manifest: when an iPhone user adds the ticket to their home screen,
// it opens straight on their own ticket (needed for notifications on iPhone).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json(
    {
      name: "HOI Week 2026 Antrean",
      short_name: "HOI Antrean",
      start_url: `/ticket/${token}`,
      scope: "/",
      display: "standalone",
      background_color: "#cddbf4",
      theme_color: "#1800ad",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
