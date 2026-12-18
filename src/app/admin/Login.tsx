"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/Field";
import { refreshRows } from "@/lib/adminCache";

export function Login() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <h1>Login admin</h1>
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setErr("");
          const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
          if (r.ok) { void refreshRows().catch(() => {}); router.refresh(); } // start loading the list before the dashboard opens
          else { setErr((await r.json()).error ?? "Gagal login"); setBusy(false); }
        }}
      >
        <Field label="Password" error={err}>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="current-password" />
        </Field>
        <button className="btn" disabled={busy}>Masuk</button>
      </form>
    </>
  );
}
