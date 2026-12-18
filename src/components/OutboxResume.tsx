"use client";
import { useEffect } from "react";
import { pendingCodes, send } from "@/lib/outbox";

/** Sends anything still queued on this device (tab closed or offline during a submit). */
export function OutboxResume() {
  useEffect(() => {
    const run = () => pendingCodes().forEach((c) => void send(c));
    run();
    addEventListener("online", run);
    return () => removeEventListener("online", run);
  }, []);
  return null;
}
