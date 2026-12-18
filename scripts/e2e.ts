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
  // a client-made code is kept, and sending the same submit again saves nothing twice
  const mine = "ST-261218-ABCDE";
  const body = { code: mine, nrp: "5", nama: "Retry Test", jabatan: "J", divisi: "D", department: "D", perusahaanTujuan: "P", keperluanDinas: "K", daerahTujuan: "T", tglBerangkat: "2026-12-08", tglKembali: "2026-12-09", estimasi: { upd: 1000000 }, signature: sigUrl };
  r = await post("/api/st", body);
  ok(r.status === 201 && (await r.json()).code === mine, "ST keeps the client code");
  r = await post("/api/st", body);
  ok(r.status === 201 && (await r.json()).code === mine, "same submit again returns the same ST");
  r = await api("/api/contact");
  const ct = await r.json();
  ok(r.ok && ct.phone === "6285609459604" && ct.name, "public contact = default admin number");
  r = await api(`/api/st/${st.code}/pdf`);
  ok(r.status === 403, "ST pdf blocked before approval");
  r = await post("/api/st", {
    nrp: "1", nama: "X", jabatan: "J", divisi: "D", department: "D", perusahaanTujuan: "P", keperluanDinas: "K", daerahTujuan: "T",
    tglBerangkat: "2026-12-08", tglKembali: "2026-12-09", estimasi: { upd: 4000000, hotel: 1000001 }, signature: sigUrl,
  });
  ok(r.status === 400 && /maksimal Rp 5\.000\.000/.test((await r.json()).error), "ST over Rp 5.000.000 rejected");
  const tumBase = {
    stCode: st.code, nrp: "999", nama: "Someone Else", jabatan: "Mekanik", divisi: "SVC", department: "Service",
    perusahaanTujuan: "PT Bara Tama Wijaya", keperluanDinas: "Jobsite", daerahTujuan: "Betung",
    tglBerangkat: "2026-12-08", tglKembali: "2027-01-07", statusJobKeterangan: "Unit belum selesai", signature: sigUrl,
  };
  r = await post("/api/tum", { ...tumBase, estimasi: { upd: 1000000 } });
  ok(r.status === 409, "TUM refused while ST is not approved");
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
  ok(view.tum?.fields?.nama === "Rendy Nata Karo Karo" && view.tum.existing === null && view.tum.limit === 3000000, "TUM prefill from ST");

  // --- TUM
  r = await post("/api/tum", { ...tumBase, estimasi: { upd: 2000000, hotel: 1000001 } });
  ok(r.status === 400 && /maksimal Rp 3\.000\.000/.test((await r.json()).error), "TUM over Rp 3.000.000 rejected");
  r = await post("/api/tum", { ...tumBase, estimasi: { upd: 2000000 } });
  const tum = await r.json(); ok(r.status === 201 && /^TUM-/.test(tum.code), "TUM created " + tum.code);
  r = await post("/api/tum", { ...tumBase, estimasi: { bbmCop: 500000 } });
  ok(r.status === 409 && /satu kali/.test((await r.json()).error), "second TUM for the same ST refused");
  r = await api(`/api/tum/${tum.code}`);
  const tv = await r.json(); ok(tv.nama === "Rendy Nata Karo Karo" && tv.stCode === st.code, "TUM keeps the ST's name, links to ST");
  r = await api(`/api/tum/${tum.code}/pdf`);
  ok(r.status === 403, "TUM pdf blocked before approval");
  cookie = saved;
  for (const s of ["spv", "edy"]) { r = await post(`/api/admin/records/${tum.code}`, { action: "approve", step: s }); ok(r.ok, "approve TUM " + s); }
  cookie = "";
  r = await api(`/api/tum/${tum.code}/pdf`);
  ok(r.status === 200, "public can download approved TUM");
  fs.writeFileSync("out-samples/e2e-tum.pdf", Buffer.from(await r.arrayBuffer()));
  r = await api(`/api/st/${st.code}`);
  const view2 = await r.json();
  ok(view2.prefill?.uangMuka === 7000000 && view2.tum.existing === tum.code, "uang muka = ST + approved TUM");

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
  const lines = Array.from({ length: 11 }, (_, i) => ({ tanggal: `2026-12-${String(10 + i).padStart(2, "0")}`, lokasi: "Betung", keperluan: i % 2 ? "BBM" : "UPD", total: 500000 + i * 1000, keterangan: "Keterangan " + (i + 1) }));
  const dk = { stCode: st.code, nrp: "702220211", nama: "Rendy Nata Karo Karo", divisi: "SVC", department: "Service", statusJob: "FIELD", beban: "PERUSAHAAN", sr: "",
    destinations: [{ nama: "Betung", mulai: "2026-12-08", selesai: "2027-01-07" }], keperluan: "Jobsite", lines,
    attachments: [{ ...f1, line: 2 }, { ...f2 }], signature: sigUrl };
  r = await post("/api/deklarasi", dk);
  const d = await r.json(); ok(r.status === 201, "deklarasi created " + d.code);
  r = await post("/api/deklarasi", dk);
  ok(r.status === 409, "second deklarasi for same ST refused");
  r = await post("/api/tum", { ...tumBase, estimasi: { upd: 500000 } });
  ok(r.status === 409, "TUM refused once the deklarasi is in");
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
  const list = await r.json(); ok(list.length === 4 && list.some((x: { type: string }) => x.type === "tum"), "dashboard lists ST, TUM and deklarasi");
  r = await api(`/api/admin/records/${d.code}`);
  ok((await r.json()).data.uangMuka === 7000000, "deklarasi uang muka includes the TUM");

  // --- people who sign (admin menu "Penanggung jawab")
  r = await api("/api/admin/signers");
  const roles = await r.json();
  ok(r.ok && roles.length === 3 && roles.every((x: { hasSignature: boolean }) => x.hasSignature), "signers listed, all with a signature");
  ok(roles.find((x: { role: string }) => x.role === "head").name === "Edy Saputra", "default Dept Head is Edy Saputra");
  r = await api("/api/admin/signers/checker", { method: "PUT", body: JSON.stringify({ paraf: sigUrl }) });
  ok(r.status === 400, "paraf only for the SPV");
  r = await api("/api/admin/signers/boss", { method: "PUT", body: JSON.stringify({ name: "X Y Z" }) });
  ok(r.status === 404, "unknown role refused");
  r = await api("/api/admin/signers/head", { method: "PUT", body: JSON.stringify({ name: "Budi Santoso", signature: sigUrl }) });
  ok(r.ok, "Dept Head changed to Budi Santoso (name + signature)");
  r = await api(`/api/admin/records/${st.code}`);
  let rec = await r.json();
  ok(rec.approvals.edy.name === "Edy Saputra" && /Edy Saputra/.test(rec.chain[1].label), "signed ST keeps Edy Saputra");
  r = await post("/api/st", {
    nrp: "702220212", nama: "Second Person", jabatan: "Mekanik", divisi: "SVC", department: "Service",
    perusahaanTujuan: "PT X", keperluanDinas: "Jobsite", daerahTujuan: "Betung",
    tglBerangkat: "2026-12-08", tglKembali: "2026-12-10", estimasi: { upd: 100000 }, signature: sigUrl,
  });
  const st2 = await r.json();
  r = await api(`/api/admin/records/${st2.code}`);
  rec = await r.json();
  ok(/Budi Santoso/.test(rec.chain[1].label), "new ST waits for Budi Santoso");
  for (const s of ["spv", "edy"]) { r = await post(`/api/admin/records/${st2.code}`, { action: "approve", step: s }); ok(r.ok, "approve new ST " + s); }
  r = await api(`/api/admin/records/${st2.code}`);
  ok((await r.json()).approvals.edy.name === "Budi Santoso", "new ST signed by Budi Santoso");
  r = await api(`/api/st/${st2.code}/pdf`);
  fs.writeFileSync("out-samples/e2e-st-newhead.pdf", Buffer.from(await r.arrayBuffer()));
  r = await api(`/api/st/${st.code}/pdf`);
  fs.writeFileSync("out-samples/e2e-st-oldhead.pdf", Buffer.from(await r.arrayBuffer()));
  for (const doc of ["st", "tum", "deklarasi"]) {
    r = await api(`/api/admin/signers/preview?doc=${doc}`);
    ok(r.ok && r.headers.get("content-type") === "application/pdf", "placement preview " + doc);
    fs.writeFileSync(`out-samples/e2e-preview-${doc}.pdf`, Buffer.from(await r.arrayBuffer()));
  }
  r = await api("/api/admin/signers/head", { method: "PUT", body: JSON.stringify({ name: "Edy Saputra" }) });
  ok(r.ok, "Dept Head name set back");
  cookie = "";
  r = await api("/api/admin/signers");
  ok(r.status === 401, "signer settings need admin login");
  console.log("ALL GOOD", st.code, d.code);
}
main();
