import { NextResponse, type NextRequest } from "next/server";
import { accessFor } from "@/lib/auth";
import { authClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?error=link", url.origin));

  const supabase = await authClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user?.email) return NextResponse.redirect(new URL("/login?error=link", url.origin));

  const access = await accessFor(data.user.email);
  if (!access) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?error=access", url.origin));
  }
  const dest = access.isAdmin && !access.instructor ? "/admin" : "/instructor";
  return NextResponse.redirect(new URL(dest, url.origin));
}
