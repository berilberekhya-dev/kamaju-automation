import type { Metadata, Viewport } from "next";
import { Barlow } from "next/font/google";
import Link from "next/link";
import { HeaderMenu } from "@/components/HeaderMenu";
import { BackButton } from "@/components/BackButton";
import { OutboxResume } from "@/components/OutboxResume";
import "./globals.css";

export const metadata: Metadata = {
  title: "Surat Tugas & Deklarasi - PT Kanitra Mitra Jayautama",
  description: "Pengajuan Surat Tugas dan Deklarasi perjalanan dinas Kamaju",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={barlow.className}>
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="home">
              <img src="/logo.svg" alt="KAMAJU - PT Kanitra Mitra Jayautama" width={144} height={50} />
            </Link>
            <HeaderMenu />
          </div>
        </header>
        <main className="wrap">
          <BackButton />
          {children}
        </main>
        <OutboxResume />
      </body>
    </html>
  );
}
