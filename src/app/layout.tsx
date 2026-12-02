import type { Metadata } from "next";
import { League_Gothic, League_Spartan, Poppins } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";

// HoI Week 2026 type: League Gothic headlines, League Spartan labels, Poppins for everything else.
const display = League_Gothic({ variable: "--font-display", subsets: ["latin"] });
const label = League_Spartan({ variable: "--font-label", subsets: ["latin"], weight: ["700"] });
const sans = Poppins({ variable: "--font-sans", subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "HOI Week 2026 · Career Mapping",
  description: "Ambil nomor antrean untuk sesi career mapping HOI Week 2026.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className={`${display.variable} ${label.variable} ${sans.variable} min-h-screen font-sans antialiased`}>
        <header className="print:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-4">
            <Link href="/" aria-label="HOI Week 2026" className="block">
              <Image src="/brand/hoi-week-2026-logo-blue.png" alt="HOI Week 2026" width={72} height={65} priority />
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
