import fs from "node:fs";
import { renderStPdf } from "../src/lib/pdf/st";
import { renderDeklarasiPdf } from "../src/lib/pdf/deklarasi";

async function main() {
  fs.mkdirSync("out-samples", { recursive: true });
  const sig = fs.existsSync("out-samples/sig.png") ? new Uint8Array(fs.readFileSync("out-samples/sig.png")) : undefined;
  const st = await renderStPdf(
    {
      nrp: "702220211", nama: "Rendy Nata Karo Karo", jabatan: "Mekanik", divisi: "SVC", department: "Service",
      perusahaanTujuan: "PT Bara Tama Wijaya", keperluanDinas: "Jobsite", daerahTujuan: "Betung",
      tglBerangkat: "2026-12-08", tglKembali: "2027-01-07", statusJobKeterangan: "Overhaul engine unit EX1200",
      estimasi: { upd: 1000000, bbmCop: 2000000, lainLain: 2000000 },
    },
    { pelaksana: sig, paraf: sig, edy: sig },
  );
  fs.writeFileSync("out-samples/st.pdf", st);
  console.log("st ok", st.length);
  const lines = [
    ["2026-10-12","SUNGAI BAUNG","UPD MEKANIK",1710000,"UPD MEKANIK 19 HARI (12 OKT - 30 OKT 2026)"],
    ["2026-10-20","SUNGAI BAUNG","BBM",600000,"UANG BBM 8804 OL"],
    ["2026-10-23","SUNGAI BAUNG","BBM",600000,"UANG BBM 8804 OL"],
    ["2026-10-30","SUNGAI BAUNG","UANG TRANSPORT",200000,"UANG SPEED SIB - PLB"],
    ["2026-11-05","MUSI BANYUASIN","UPD MEKANIK",450000,"UPD MEKANIK 5 HARI (06 NOV - 09 NOV 2026)"],
    ["2026-11-07","MUSI BANYUASIN","HOTEL",300000,"UANG HOTEL CERIA"],
    ["2026-11-08","MUSI BANYUASIN","HOTEL",300000,"UANG HOTEL CERIA"],
    ["2026-11-08","MUSI BANYUASIN","TRAVEL TOOL FROM PLB",100000,"KIRIM TOOL DARI PALEMBANG"],
    ["2026-11-05","PALEMBANG","CONSUMABLE",41000,"CONSUMABLE"],
    ["2026-11-06","PALEMBANG","MAKAN",25000,"Makan malam di perjalanan pulang dari site menuju bandara, sangat panjang keterangannya sampai dua baris"],
    ["2026-11-06","PALEMBANG","PARKIR",5000,"PARKIR"],
  ];
  for (const n of [9, 11]) {
    const dk = await renderDeklarasiPdf(
      { stCode: "ST-261211-AB12", nrp: "702240558", nama: "Dimas Pratama Abimayu", divisi: "Mekanik", department: "Service", statusJob: "RFU", sr: "", beban: "",
        destinations: [{nama:"Sungai Baung",mulai:"2026-10-13",selesai:"2026-10-30"},{nama:"Musi Banyuasin",mulai:"2026-11-05",selesai:"2026-11-09"}],
        keperluan: "Jobsite to Sungai Baung",
        lines: lines.slice(0, n).map(l => ({ tanggal: l[0] as string, lokasi: l[1] as string, keperluan: l[2] as string, total: l[3] as number, keterangan: l[4] as string })),
        uangMuka: 5000000, attachments: [], tempat: "Palembang" },
      { pelaksana: sig, maulyna: sig, andi: sig, edy: sig }, { tanggalSurat: "2026-11-11" });
    fs.writeFileSync(`out-samples/dkl${n}.pdf`, dk);
  }
}
main();
