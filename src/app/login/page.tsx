import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Please request a new one.",
  access: "This email is not on the instructor list. Ask the organiser to add you.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const viewer = await getViewer();
  if (viewer) redirect(viewer.isAdmin && !viewer.instructor ? "/admin" : "/instructor");
  const { error } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="text-2xl font-semibold">Instructor sign-in</h1>
      <p className="mb-6 mt-2 text-sm text-muted">We&apos;ll email you a link to sign in. No password needed.</p>
      <LoginForm initialError={error ? ERRORS[error] : undefined} />
    </main>
  );
}
