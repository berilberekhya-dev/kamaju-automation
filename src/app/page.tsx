import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Pengajuan Surat Tugas &amp; Deklarasi</h1>
      <p className="sub">PT Kanitra Mitra Jayautama. Tidak perlu login — isi form, tanda tangan di layar, simpan kode dokumen Anda.</p>
      <div className="tiles">
        <Link className="tile" href="/st/new"><b>1. Buat Surat Tugas (ST)</b>Isi sebelum berangkat ke job site. Setelah ditandatangani, diperiksa SPV lalu disetujui Edy Saputra.</Link>
        <Link className="tile" href="/deklarasi/new"><b>2. Buat Deklarasi</b>Isi setelah kembali dari job site: rincian pengeluaran, nota, dan tanda tangan. Perlu kode ST yang sudah disetujui.</Link>
        <Link className="tile" href="/status"><b>Cek status &amp; unduh PDF</b>Masukkan kode ST atau Deklarasi Anda untuk melihat sudah sampai persetujuan mana.</Link>
      </div>
    </>
  );
}
