import { NextResponse } from "next/server";
import { getTicket } from "@/lib/ticket";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ticket = await getTicket(token);
  if (!ticket) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json(ticket, { headers: { "Cache-Control": "no-store" } });
}
