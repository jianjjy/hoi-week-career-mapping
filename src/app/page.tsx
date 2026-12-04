import RegistrationForm from "@/components/RegistrationForm";
import { loadFormData } from "@/lib/form-data";

export const dynamic = "force-dynamic";

// Walk-in queue: this is the address in the QR code on the poster and the TV.
export default async function Home() {
  return <RegistrationForm {...await loadFormData()} mode="walk_in" />;
}
