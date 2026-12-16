import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Surat Tugas & Deklarasi - PT Kanitra Mitra Jayautama",
  description: "Pengajuan Surat Tugas dan Deklarasi perjalanan dinas Kamaju",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/">KAMAJU · Surat Tugas &amp; Deklarasi</Link>
            <span className="sp" />
            <Link href="/admin" style={{ fontWeight: 400, opacity: 0.85 }}>Admin</Link>
          </div>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
