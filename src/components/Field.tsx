"use client";
/** wide: takes two columns in a .grid.four / .grid (for long values such as a name) */
export function Field({ label, req, error, wide, children }: { label: string; req?: boolean; error?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={["field", wide && "wide", error && "invalid"].filter(Boolean).join(" ")}>
      <label>
        <span className="f">{label}{req && <span className="req"> *</span>}</span>
        {children}
      </label>
      {error && <div className="err">{error}</div>}
    </div>
  );
}
