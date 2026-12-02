import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "HoI Week Career Mapping",
  description: "Register for a career mapping session at HoI Week.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} min-h-screen font-sans antialiased`}>
        <header className="border-b border-line bg-surface print:hidden">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
            {/* Logo placeholder: replace with <Image src="/logo.png" …/> when the logo arrives. */}
            <Link href="/" className="flex items-center gap-2 font-semibold">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm text-white">H</span>
              HoI Week
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
