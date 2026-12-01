"use client";
import { createClient } from "@supabase/supabase-js";

/** Browser client, used only to upload files to signed upload URLs. */
export function browserStorage() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  }).storage;
}
