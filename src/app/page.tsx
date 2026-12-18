import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Pengajuan Surat Tugas, Tambahan Uang Muka &amp; Deklarasi</h1>
      <div className="tiles">
        <Link className="tile" href="/st/new"><b>1. Buat Surat Tugas (ST)</b>Isi sebelum berangkat ke job site</Link>
        <Link className="tile" href="/tum/new"><b>2. Tambahan Uang Muka (TUM)</b>Jika uang muka ST tidak cukup. Perlu kode ST yang sudah disetujui</Link>
        <Link className="tile" href="/deklarasi/new"><b>3. Buat Deklarasi</b>Isi setelah kembali dari job site. Perlu kode ST yang sudah disetujui</Link>
        <Link className="tile" href="/status"><b>Cek status &amp; unduh PDF</b>Masukkan kode ST, TUM, atau Deklarasi Anda untuk melihat sudah sampai persetujuan mana</Link>
      </div>
    </>
  );
}
