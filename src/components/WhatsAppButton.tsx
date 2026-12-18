"use client";
import { useEffect, useState } from "react";

// The admin can change (Penanggung jawab), so the number comes from the server; this is what shows until it arrives.
const FALLBACK = { name: "Maulyna", phone: "6285609459604" };
let known: { name: string; phone: string } | null = null;

/** "Chat admin di WhatsApp" button with a ready-written message. `message` may use {admin} for the admin's first name. */
export function WhatsAppButton({ message, className = "btn wa" }: { message: string; className?: string }) {
  const [c, setC] = useState(known ?? FALLBACK);
  useEffect(() => {
    if (known) return;
    fetch("/api/contact").then((r) => r.json()).then((j) => {
      if (j.phone) { known = { name: j.name, phone: j.phone }; setC(known); }
    }).catch(() => {});
  }, []);
  const first = c.name.split(" ")[0];
  const href = `https://wa.me/${c.phone}?text=${encodeURIComponent(message.replaceAll("{admin}", first))}`;
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer">
      <svg viewBox="0 0 32 32" aria-hidden><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.4.7 4.7 1.9 6.600L3.200 29l7.100-2.100A12.500 12.500 0 0 0 16 28c6.900 0 12.600-5.600 12.600-12.500S22.900 3 16 3zm0 22.800c-1.900 0-3.700-.5-5.300-1.500l-.4-.2-4.200 1.200 1.200-4.100-.3-.4a10.200 10.200 0 0 1-1.600-5.500C5.400 9.800 10.100 5.200 16 5.200s10.600 4.600 10.600 10.300S21.900 25.800 16 25.800zm5.800-7.600c-.3-.2-1.900-.9-2.200-1s-.5-.2-.7.200-.8 1-1 1.200-.4.200-.7.100a8.700 8.700 0 0 1-4.300-3.800c-.3-.6.300-.5.900-1.700.1-.2.100-.4 0-.5l-1-2.300c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.100-.8.400s-1.100 1.100-1.100 2.600 1.100 3 1.300 3.200 2.200 3.400 5.400 4.700c2 .8 2.800.9 3.800.7.600-.1 1.900-.8 2.200-1.500s.3-1.400.2-1.500-.3-.2-.6-.4z" /></svg>
      Chat admin di WhatsApp ({first})
    </a>
  );
}
