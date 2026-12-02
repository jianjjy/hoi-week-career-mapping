import * as QRCode from "qrcode";
import { requireAdmin } from "@/lib/auth";
import { siteOrigin } from "@/lib/origin";
import { adminDb } from "@/lib/supabase/admin";
import PrintButton from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function PosterPage() {
  await requireAdmin();
  const url = `${await siteOrigin()}/`;
  const [svg, settings, topics] = await Promise.all([
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1c1b19", light: "#ffffff" } }),
    adminDb().from("settings").select("event_name").eq("id", 1).single(),
    adminDb().from("topics").select("name_en, name_id").eq("active", true).order("sort"),
  ]);
  const topicNames = (topics.data ?? []).map((t) => t.name_en).join(" · ");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">Print on A4. The QR code opens {url}</p>
        <PrintButton />
      </div>
      <section className="poster mx-auto flex flex-col items-center rounded-3xl border border-line bg-white p-10 text-center print:rounded-none print:border-0">
        <p className="text-lg font-semibold uppercase tracking-widest text-accent">{settings.data?.event_name ?? "HoI Week"}</p>
        <h1 className="mt-2 text-5xl font-bold leading-tight">Career Mapping</h1>
        <p className="mt-2 text-xl text-muted">{topicNames}</p>
        <div className="mt-8 w-full max-w-md" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="mt-8 text-3xl font-bold">Scan to take a queue number</p>
        <p className="mt-1 text-2xl text-muted">Pindai untuk ambil nomor antrean</p>
        <ol className="mt-8 grid w-full max-w-xl gap-3 text-left text-lg sm:grid-cols-3">
          <li className="rounded-xl bg-canvas p-4">
            <span className="block text-2xl font-bold text-accent">1</span>Scan &amp; fill in
            <span className="block text-sm text-muted">Pindai &amp; isi data</span>
          </li>
          <li className="rounded-xl bg-canvas p-4">
            <span className="block text-2xl font-bold text-accent">2</span>Turn on notifications
            <span className="block text-sm text-muted">Aktifkan notifikasi</span>
          </li>
          <li className="rounded-xl bg-canvas p-4">
            <span className="block text-2xl font-bold text-accent">3</span>Come when called
            <span className="block text-sm text-muted">Datang saat dipanggil</span>
          </li>
        </ol>
        <p className="mt-8 break-all text-sm text-muted">{url}</p>
      </section>
    </main>
  );
}
