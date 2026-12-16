"use client";
export function Field({ label, req, error, children }: { label: string; req?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="f">{label}{req && <span className="req"> *</span>}</label>
      {children}
      {error && <div className="err">{error}</div>}
    </div>
  );
}
