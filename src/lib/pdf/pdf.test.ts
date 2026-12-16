import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { renderStPdf, totalEstimasi } from "./st";
import { renderDeklarasiPdf, totalPengeluaran } from "./deklarasi";
import { jumlahHari } from "../format";

describe("forms", () => {
  it("ST: totals and a one-page landscape PDF", async () => {
    const data = {
      nrp: "1", nama: "A", jabatan: "B", divisi: "C", department: "D", perusahaanTujuan: "E", keperluanDinas: "F",
      daerahTujuan: "G", tglBerangkat: "2026-12-08", tglKembali: "2027-01-07", estimasi: { upd: 1000000, hotel: 250000 },
    };
    expect(totalEstimasi(data)).toBe(1250000);
    expect(jumlahHari(data.tglBerangkat, data.tglKembali)).toBe(30);
    const pdf = await PDFDocument.load(await renderStPdf(data));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeGreaterThan(pdf.getPage(0).getHeight());
  });
  it("Deklarasi: grows past 9 lines and still fits one form page", async () => {
    const lines = Array.from({ length: 15 }, (_, i) => ({ tanggal: "2026-10-12", lokasi: "X", keperluan: "BBM", total: 1000 + i }));
    const d = {
      stCode: "ST-1", nrp: "1", nama: "A", divisi: "B", department: "C", statusJob: "FIELD", destinations: [{ nama: "X", mulai: "2026-10-12", selesai: "2026-10-14" }],
      keperluan: "K", lines, uangMuka: 5000, attachments: [], tempat: "Palembang",
    };
    expect(totalPengeluaran(d)).toBe(15 * 1000 + 105);
    const pdf = await PDFDocument.load(await renderDeklarasiPdf(d, {}, { tanggalSurat: "2026-11-11" }));
    expect(pdf.getPageCount()).toBe(1);
  });
});
