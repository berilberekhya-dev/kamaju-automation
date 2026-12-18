"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/Field";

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
          else if (c.startsWith("TUM-")) router.push(`/tum/${c}`);
          else if (c.startsWith("DKL-")) router.push(`/deklarasi/${c}`);
        }}
      >
        <Field label="Kode dokumen (contoh: ST-261216-AB12C)">
          <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ST-…, TUM-… atau DKL-…" autoFocus />
        </Field>
        <button className="btn">Lihat status</button>
      </form>
    </>
  );
}
