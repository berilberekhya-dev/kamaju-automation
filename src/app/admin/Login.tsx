"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
          if (r.ok) router.refresh();
          else { setErr((await r.json()).error ?? "Gagal login"); setBusy(false); }
        }}
      >
        <label className="f">Password</label>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="current-password" />
        {err && <div className="err">{err}</div>}
        <div style={{ marginTop: 12 }}><button className="btn" disabled={busy}>Masuk</button></div>
      </form>
    </>
  );
}
