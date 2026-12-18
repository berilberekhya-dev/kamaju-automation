/** Grey placeholders shaped like the content that is loading, so the page has its form straight away. */
export const Sk = ({ w = "100%", h = 14, r = 6, style }: { w?: number | string; h?: number; r?: number; style?: React.CSSProperties }) => (
  <span className="sk" style={{ width: w, height: h, borderRadius: r, ...style }} />
);
const Busy = ({ children, label = "Memuat" }: { children: React.ReactNode; label?: string }) => (
  <div role="status" aria-busy="true" aria-label={label}>{children}</div>
);

export function DocListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Busy label="Memuat daftar dokumen">
      {Array.from({ length: rows }, (_, i) => (
        <div className="docrow" key={i} aria-hidden>
          <div className="l1"><Sk w={150} /><Sk w={70} h={20} r={10} /></div>
          <Sk w={`${55 + ((i * 13) % 30)}%`} h={16} style={{ margin: "6px 0" }} />
          <div className="l3"><Sk w={120} h={12} /><Sk w={70} h={12} /></div>
        </div>
      ))}
    </Busy>
  );
}

export function StatusSkeleton() {
  return (
    <Busy label="Memuat status">
      <Sk w={180} h={28} style={{ margin: "6px 0 14px" }} />
      <div className="card" aria-hidden>
        <Sk w={90} h={12} />
        <Sk w={240} h={34} style={{ margin: "8px 0" }} />
        <Sk w="60%" h={14} />
        <Sk w={130} h={24} r={12} style={{ margin: "14px 0" }} />
        <Sk w={150} h={18} style={{ margin: "10px 0" }} />
        {[70, 55, 62].map((w, i) => <Sk key={i} w={`${w}%`} h={14} style={{ margin: "10px 0" }} />)}
        <Sk w={130} h={40} r={10} style={{ marginTop: 14 }} />
      </div>
    </Busy>
  );
}

export function DetailSkeleton() {
  return (
    <Busy label="Memuat dokumen">
      <Sk w="55%" h={28} style={{ margin: "6px 0 10px" }} />
      <Sk w="75%" h={14} />
      <div className="card" aria-hidden style={{ marginTop: 14 }}>
        <Sk w={120} h={18} />
        {[60, 72, 50].map((w, i) => <Sk key={i} w={`${w}%`} h={14} style={{ margin: "12px 0" }} />)}
        <div className="row"><Sk w={190} h={40} r={10} /><Sk w={150} h={40} r={10} /></div>
      </div>
      <div className="card" aria-hidden><Sk w={120} h={18} /><PdfSkeleton /></div>
    </Busy>
  );
}

export function SignersSkeleton() {
  return (
    <Busy label="Memuat penanggung jawab">
      {[0, 1, 2].map((i) => (
        <div className="card" key={i} aria-hidden>
          <Sk w={110} h={12} />
          <Sk w={200} h={24} style={{ margin: "8px 0" }} />
          <Sk w="45%" h={12} />
          <Sk w={140} h={70} r={8} style={{ marginTop: 12 }} />
        </div>
      ))}
    </Busy>
  );
}

export function FormSkeleton() {
  return (
    <Busy label="Memuat data">
      {[4, 3].map((n, i) => (
        <div className="card" key={i} aria-hidden>
          <Sk w={150} h={18} style={{ marginBottom: 12 }} />
          <div className="grid">{Array.from({ length: n }, (_, j) => <div key={j}><Sk w={90} h={12} style={{ marginBottom: 6 }} /><Sk h={38} r={8} /></div>)}</div>
        </div>
      ))}
    </Busy>
  );
}

/** A blank A4 page with grey lines, the size the PDF page will have. */
export function PdfSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Memuat pratinjau PDF" className="pdf-sk" style={{ aspectRatio: "210 / 297" }}>
      <Sk w="45%" h={18} style={{ margin: "0 auto" }} />
      <Sk w="100%" h={60} r={4} style={{ marginTop: 14 }} />
      {Array.from({ length: 9 }, (_, i) => <Sk key={i} w="100%" h={16} r={3} style={{ marginTop: 10 }} />)}
      <div className="row" style={{ marginTop: 18, justifyContent: "space-between" }}><Sk w="28%" h={60} r={4} /><Sk w="28%" h={60} r={4} /><Sk w="28%" h={60} r={4} /></div>
    </div>
  );
}
