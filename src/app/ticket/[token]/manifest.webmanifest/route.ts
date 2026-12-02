import { NextResponse } from "next/server";
import { TOKEN_RE } from "@/lib/ticket";

// Per-ticket manifest: when an iPhone user adds the ticket to their home screen,
// it opens straight on their own ticket (needed for notifications on iPhone).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json(
    {
      name: "HoI Week Queue",
      short_name: "HoI Queue",
      start_url: `/ticket/${token}`,
      scope: "/",
      display: "standalone",
      background_color: "#f6f5f2",
      theme_color: "#d9480f",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
