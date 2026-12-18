import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage } from "pdf-lib";
import { renderStPdf, totalEstimasi } from "./st";
import { receiptSize, renderDeklarasiPdf, totalPengeluaran } from "./deklarasi";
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
  it("ST: every amount row shows the same ': Rp.' at the same x, ticked or not", async () => {
    const text = vi.spyOn(PDFPage.prototype, "drawText");
    await renderStPdf({
      nrp: "1", nama: "A", jabatan: "B", divisi: "C", department: "D", perusahaanTujuan: "E", keperluanDinas: "F",
      daerahTujuan: "G", tglBerangkat: "2026-12-08", tglKembali: "2027-01-07", estimasi: { hotel: 250000 },
    });
    const rp = text.mock.calls.filter(([t]) => /Rp/.test(t));
    text.mockRestore();
    expect(rp.map(([t]) => t)).toEqual(Array(14).fill(": Rp.")); // 12 items + total + uang muka
    expect(new Set(rp.map(([, o]) => o?.x)).size).toBe(1);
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
  it("approvers' names come from the settings, in capitals", async () => {
    const text = vi.spyOn(PDFPage.prototype, "drawText");
    await renderStPdf({
      nrp: "1", nama: "A", jabatan: "B", divisi: "C", department: "D", perusahaanTujuan: "E", keperluanDinas: "F",
      daerahTujuan: "G", tglBerangkat: "2026-12-08", tglKembali: "2026-12-09", estimasi: { hotel: 1 },
    }, {}, { pemberiTugas: "Budi Santoso" });
    await renderDeklarasiPdf({
      stCode: "ST-1", nrp: "1", nama: "A", divisi: "B", department: "C", statusJob: "FIELD", destinations: [{ nama: "X", mulai: "2026-10-12", selesai: "2026-10-14" }],
      keperluan: "K", lines: [{ tanggal: "2026-10-12", lokasi: "X", keperluan: "BBM", total: 1 }], uangMuka: 1, attachments: [], tempat: "Palembang",
    }, {}, { tanggalSurat: "2026-11-11", names: { maulyna: "Siti Aminah", andi: "Rudi", edy: "Budi Santoso" } });
    const all = text.mock.calls.map(([t]) => t);
    text.mockRestore();
    expect(all).toContain("(BUDI SANTOSO)");
    expect(all).toEqual(expect.arrayContaining(["SITI AMINAH", "RUDI", "BUDI SANTOSO"]));
    expect(all.some((t) => /EDY|MAULYNA|ANDI/.test(t))).toBe(false);
  });
  it("receipts share a page only when they keep their own size", () => {
    expect(receiptSize(1200, 1600)).toBe("full"); // phone photo of a receipt
    expect(receiptSize(600, 1800)).toBe("full"); // long fuel receipt
    expect(receiptSize(1600, 1000)).toBe("half"); // landscape receipt: two per page
    expect(receiptSize(340, 460)).toBe("quarter"); // small receipt: four per page
    expect(receiptSize(450, 520)).toBe("full"); // would have to shrink to fit a quarter
  });
});
