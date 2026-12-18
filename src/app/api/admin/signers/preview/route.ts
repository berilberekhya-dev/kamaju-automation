import { handle, pdfResponse, requireAdmin } from "@/lib/http";
import { getSignerImage, getSigners } from "@/lib/signers";
import { renderStPdf } from "@/lib/pdf/st";
import { renderDeklarasiPdf } from "@/lib/pdf/deklarasi";
import type { DeklarasiData, StData } from "@/lib/types";
import { todayJakarta } from "@/lib/format";

export const runtime = "nodejs";
export const maxDuration = 30;

const SAMPLE_ST: StData = {
  nrp: "000000", nama: "Contoh Karyawan", jabatan: "Mekanik", divisi: "SVC", department: "Service",
  perusahaanTujuan: "PT Contoh", keperluanDinas: "Contoh tampilan tanda tangan", daerahTujuan: "Palembang",
  tglBerangkat: "2026-12-01", tglKembali: "2026-12-03", estimasi: { upd: 300000, hotel: 500000 },
};
const SAMPLE_DKL: DeklarasiData = {
  stCode: "ST-CONTOH", nrp: "000000", nama: "Contoh Karyawan", divisi: "SVC", department: "Service", statusJob: "FIELD",
  beban: "PERUSAHAAN", destinations: [{ nama: "Palembang", mulai: "2026-12-01", selesai: "2026-12-03" }],
  keperluan: "Contoh tampilan tanda tangan", lines: [{ tanggal: "2026-12-01", lokasi: "Palembang", keperluan: "UPD", total: 300000 }],
  uangMuka: 800000, attachments: [], tempat: "Palembang",
};

/** Admin: a sample form with every current signature stamped, to check the placement. */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const doc = new URL(req.url).searchParams.get("doc") ?? "st";
    const s = await getSigners();
    if (doc === "deklarasi") {
      const pdf = await renderDeklarasiPdf(
        SAMPLE_DKL,
        { maulyna: await getSignerImage("checker", "signature"), andi: await getSignerImage("spv", "signature"), edy: await getSignerImage("head", "signature") },
        { tanggalSurat: todayJakarta(), names: { maulyna: s.checker.name, andi: s.spv.name, edy: s.head.name } },
      );
      return pdfResponse(pdf, "Contoh-Deklarasi.pdf");
    }
    const pdf = await renderStPdf(
      SAMPLE_ST,
      { paraf: await getSignerImage("spv", "paraf"), edy: await getSignerImage("head", "signature") },
      { pemberiTugas: s.head.name, ...(doc === "tum" ? { tumOf: "ST-CONTOH" } : {}) },
    );
    return pdfResponse(pdf, doc === "tum" ? "Contoh-TUM.pdf" : "Contoh-Surat-Tugas.pdf");
  } catch (e) {
    return handle(e);
  }
}
