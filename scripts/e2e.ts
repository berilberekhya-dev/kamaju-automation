/* End-to-end smoke test against a running dev server (local store).
 * Usage: BASE=http://localhost:3111 ADMIN_PASSWORD=test123 npx tsx scripts/e2e.ts */
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";

const BASE = process.env.BASE ?? "http://localhost:3000";
let cookie = "";
const sigPng = fs.readFileSync("out-samples/sig.png");
const sigUrl = "data:image/png;base64," + sigPng.toString("base64");

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", cookie, ...(init.headers ?? {}) } });
  const sc = res.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  return res;
}
function ok(cond: unknown, msg: string) {
  if (!cond) { console.error("FAIL:", msg); process.exit(1); }
  console.log("ok  ", msg);
}
const post = (p: string, b: unknown) => api(p, { method: "POST", body: JSON.stringify(b) });

async function main() {
  // --- ST
  let r = await post("/api/st", { nrp: "", estimasi: {} });
  ok(r.status === 400, "empty ST rejected");
  r = await post("/api/st", {
    nrp: "702220211", nama: "Rendy Nata Karo Karo", jabatan: "Mekanik", divisi: "SVC", department: "Service",
    perusahaanTujuan: "PT Bara Tama Wijaya", keperluanDinas: "Jobsite", daerahTujuan: "Betung",
    tglBerangkat: "2026-12-08", tglKembali: "2027-01-07", statusJobKeterangan: "Overhaul unit",
    estimasi: { upd: 1000000, bbmCop: 2000000, lainLain: 2000000 }, signature: sigUrl,
  });
  const st = await r.json();
  ok(r.status === 201 && /^ST-/.test(st.code), "ST created " + st.code);
  r = await api(`/api/st/${st.code}/pdf`);
  ok(r.status === 403, "ST pdf blocked before approval");
  r = await api(`/api/deklarasi`, { method: "POST", body: JSON.stringify({ stCode: st.code }) });
  ok(r.status === 400, "deklarasi without data rejected");

  // --- admin
  r = await post("/api/login", { password: "wrong" });
  ok(r.status === 401, "wrong password rejected");
  r = await api("/api/admin/records");
  ok(r.status === 401, "admin api needs login");
  r = await post("/api/login", { password: process.env.ADMIN_PASSWORD ?? "test123" });
  ok(r.ok, "admin login");
  r = await post(`/api/admin/records/${st.code}`, { action: "approve", step: "edy" });
  ok(r.status === 409, "cannot skip SPV step");
  r = await post(`/api/admin/records/${st.code}`, { action: "approve", step: "spv" });
  ok(r.status === 422, "approve blocked until signature uploaded");
  for (const k of ["andi_paraf", "edy", "maulyna", "andi"]) {
    r = await api(`/api/admin/signatures/${k}`, { method: "PUT", body: JSON.stringify({ image: sigUrl }) });
    ok(r.ok, "signature stored " + k);
  }
  r = await post(`/api/admin/records/${st.code}`, { action: "approve", step: "spv" });
  ok(r.ok, "SPV paraf placed");
  r = await api(`/api/st/${st.code}/pdf`);
  ok(r.status === 200, "admin gets partial ST pdf");
  fs.writeFileSync("out-samples/e2e-st-partial.pdf", Buffer.from(await r.arrayBuffer()));
  r = await post(`/api/admin/records/${st.code}`, { action: "undo" });
  ok(r.ok, "undo last approval");
  for (const s of ["spv", "edy"]) { r = await post(`/api/admin/records/${st.code}`, { action: "approve", step: s }); ok(r.ok, "approve " + s); }
  const saved = cookie; cookie = "";
  r = await api(`/api/st/${st.code}/pdf`);
  ok(r.status === 200, "public can download approved ST");
  fs.writeFileSync("out-samples/e2e-st.pdf", Buffer.from(await r.arrayBuffer()));
  r = await api(`/api/st/${st.code}`);
  const view = await r.json();
  ok(view.prefill?.uangMuka === 5000000, "prefill uang muka = total estimasi");

  // --- uploads + deklarasi
  const jpeg = fs.readFileSync("out-samples/receipt.jpg");
  r = await post("/api/files", { stCode: "ST-NOPE", name: "x.jpg", mime: "image/jpeg", base64: jpeg.toString("base64") });
  ok(r.status === 403, "upload needs valid ST");
  r = await post("/api/files", { stCode: st.code, name: "x.jpg", mime: "image/png", base64: jpeg.toString("base64") });
  ok(r.status === 400, "mismatched mime rejected");
  r = await post("/api/files", { stCode: st.code, name: "nota1.jpg", mime: "image/jpeg", base64: jpeg.toString("base64") });
  const f1 = await r.json(); ok(r.ok, "receipt uploaded");
  const sub = await PDFDocument.create(); sub.addPage([300, 400]).drawText("NOTA PDF", { x: 50, y: 200 });
  r = await post("/api/files", { stCode: st.code, name: "nota2.pdf", mime: "application/pdf", base64: Buffer.from(await sub.save()).toString("base64") });
  const f2 = await r.json(); ok(r.ok, "pdf receipt uploaded");
  const lines = Array.from({ length: 11 }, (_, i) => ({ tanggal: `2026-12-${String(10 + i).padStart(2, "0")}`, lokasi: "Betung", keperluan: i % 2 ? "BBM" : "UPD MEKANIK", total: 500000 + i * 1000, keterangan: "Keterangan " + (i + 1) }));
  const dk = { stCode: st.code, nrp: "702220211", nama: "Rendy Nata Karo Karo", divisi: "SVC", department: "Service", statusJob: "FIELD", beban: "PERUSAHAAN", sr: "",
    destinations: [{ nama: "Betung", mulai: "2026-12-08", selesai: "2027-01-07" }], keperluan: "Jobsite", lines,
    attachments: [{ ...f1, line: 2 }, { ...f2 }], signature: sigUrl };
  r = await post("/api/deklarasi", dk);
  const d = await r.json(); ok(r.status === 201, "deklarasi created " + d.code);
  r = await post("/api/deklarasi", dk);
  ok(r.status === 409, "second deklarasi for same ST refused");
  cookie = saved;
  for (const s of ["maulyna", "andi"]) { r = await post(`/api/admin/records/${d.code}`, { action: "approve", step: s }); ok(r.ok, "approve " + s); }
  r = await api(`/api/deklarasi/${d.code}/pdf`);
  ok(r.status === 200, "admin partial deklarasi pdf");
  const partial = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync("out-samples/e2e-dkl-partial.pdf", partial);
  const pdf = await PDFDocument.load(partial);
  ok(pdf.getPageCount() === 3, `deklarasi pdf = form + photo page + pdf attachment page (pages=${pdf.getPageCount()})`);
  const sv = cookie; cookie = "";
  r = await api(`/api/deklarasi/${d.code}/pdf`);
  ok(r.status === 403, "public blocked until final approval");
  cookie = sv;
  r = await post(`/api/admin/records/${d.code}`, { action: "approve", step: "edy" });
  ok(r.ok, "edy final");
  r = await api("/api/admin/records");
  const list = await r.json(); ok(list.length === 2, "dashboard lists 2 records");
  console.log("ALL GOOD", st.code, d.code);
}
main();
