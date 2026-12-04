import type { Metadata } from "next";
import RegistrationForm from "@/components/RegistrationForm";
import { loadFormData } from "@/lib/form-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pesan jam · HOI Week 2026" };

// Booking a scheduled time in advance. Share this link before the event.
export default async function SchedulePage() {
  return <RegistrationForm {...await loadFormData()} mode="scheduled" />;
}
