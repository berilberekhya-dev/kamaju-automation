"use client";
import { useEffect, useState } from "react";

// The admin can change (Penanggung jawab), so the number comes from the server; this is what shows until it arrives.
const FALLBACK = { name: "Maulyna", phone: "6285609459604" };
let known: { name: string; phone: string } | null = null;

/** "Chat admin di WhatsApp" button with a ready-written message. `message` may use {admin} for the admin's first name. */
export function WhatsAppButton({ message, className = "btn sec" }: { message: string; className?: string }) {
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
      Chat admin di WhatsApp ({first})
    </a>
  );
}
