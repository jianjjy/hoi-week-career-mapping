import * as QRCode from "qrcode";
import { requireAdmin } from "@/lib/auth";
import { siteOrigin } from "@/lib/origin";
import { adminDb } from "@/lib/supabase/admin";
import PrintButton from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function PosterPage() {
  await requireAdmin();
  const url = `${await siteOrigin()}/`;
  const [svg, topics] = await Promise.all([
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1c1b19", light: "#ffffff" } }),
    adminDb().from("topics").select("name_en, name_id").eq("active", true).order("sort"),
  ]);
  const topicNames = (topics.data ?? []).map((t) => t.name_id).join(" · ");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">Print on A4. The QR code opens {url}</p>
        <PrintButton />
      </div>
      <section className="poster relative mx-auto flex flex-col items-center overflow-hidden rounded-[24px] bg-canvas px-10 pt-10 pb-[30%] text-center print:rounded-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/hoi-week-2026-logo-blue.png" alt="HOI Week 2026" className="h-28 w-auto" />
        <h1 className="headline mt-6 text-8xl">Career Mapping</h1>
        <p className="mt-2 text-xl font-bold uppercase tracking-wide">{topicNames}</p>
        <div className="mt-8 w-full max-w-sm rounded-[24px] bg-white p-5" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="headline mt-8 text-6xl">Pindai untuk ambil nomor antrean</p>
        <ol className="mt-8 grid w-full max-w-xl gap-3 text-left sm:grid-cols-3">
          <li className="panel p-4">
            <span className="headline block text-4xl">1</span>Pindai &amp; isi data
          </li>
          <li className="panel p-4">
            <span className="headline block text-4xl">2</span>Aktifkan notifikasi
          </li>
          <li className="panel p-4">
            <span className="headline block text-4xl">3</span>Datang saat dipanggil
          </li>
        </ol>
        <p className="mt-8 break-all text-sm text-muted">{url}</p>
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[30%] bg-[url('/brand/batik-clouds-light.jpg')] bg-cover bg-bottom"
        />
      </section>
    </main>
  );
}
