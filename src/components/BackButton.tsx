"use client";
import { usePathname, useRouter } from "next/navigation";

export function BackButton() {
  const router = useRouter();
  if (usePathname() === "/") return null;
  return (
    <button type="button" className="back" aria-label="Kembali" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
}
