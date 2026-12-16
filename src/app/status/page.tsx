"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function StatusLookup() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <>
      <h1>Cek status dokumen</h1>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          const c = code.trim().toUpperCase();
          if (c.startsWith("ST-")) router.push(`/st/${c}`);
          else if (c.startsWith("DKL-")) router.push(`/deklarasi/${c}`);
        }}
      >
        <label className="f">Kode dokumen (contoh: ST-261216-AB12C)</label>
        <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ST-… atau DKL-…" autoFocus />
        <div style={{ marginTop: 12 }}><button className="btn">Lihat status</button></div>
      </form>
    </>
  );
}
