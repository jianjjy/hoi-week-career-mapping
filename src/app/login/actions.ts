"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accessFor } from "@/lib/auth";
import { authClient } from "@/lib/supabase/server";

export type LoginState = { sent?: boolean; error?: string; email?: string };

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export async function sendLoginLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email address." };

  // Only instructors and admins on the list get a link. Same answer either way, so the list isn't revealed.
  const access = await accessFor(email);
  if (access) {
    const supabase = await authClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${await siteUrl()}/auth/callback`, shouldCreateUser: true },
    });
    if (error) {
      console.error("signInWithOtp", error);
      if (error.status === 429) return { error: "Too many sign-in emails were sent. Please wait a few minutes and try again." };
      return { error: "Could not send the sign-in link. Please try again." };
    }
  }
  return { sent: true };
}

export async function signInWithPassword(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };

  const access = await accessFor(email);
  if (!access) return { error: "Wrong email or password.", email };

  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return { error: "Too many attempts. Please wait a minute and try again.", email };
    return { error: "Wrong email or password. If you don't have a password yet, ask the organiser to set one.", email };
  }
  redirect(access.isAdmin && !access.instructor ? "/admin" : "/instructor");
}
