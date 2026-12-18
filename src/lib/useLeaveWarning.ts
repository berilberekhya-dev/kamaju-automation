"use client";
import { useEffect } from "react";
import { ask } from "./ask";

const askLeave = () =>
  ask({ title: "Tinggalkan halaman ini?", message: "Data yang sudah diisi akan hilang.", ok: "Tinggalkan", cancel: "Tetap di sini", danger: true });
const guarded = () => !!window.history.state?.leaveGuard;
const pushGuard = () => { if (!guarded()) window.history.pushState({ leaveGuard: true }, "", window.location.href); };

/** While `dirty`, warns before refresh/close, in-app links, the Kembali button and the browser's own back.
 *  Browser back cannot be cancelled, so a duplicate history entry absorbs the first press. */
export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    let leaving = false;
    pushGuard();
    const goBack = (steps: number) => {
      leaving = true;
      if (window.history.length > 2) window.history.go(-steps);
      else window.location.assign("/");
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (!leaving) e.preventDefault(); };
    const onPop = async () => {
      if (leaving || guarded()) return;
      pushGuard();
      if (await askLeave()) goBack(2);
    };
    const onClick = async (e: MouseEvent) => {
      if (leaving || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = (e.target as Element).closest<HTMLElement>("a[href]:not([target=_blank]), .back");
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      if (!(await askLeave())) return;
      if (el.matches(".back")) goBack(2);
      else { leaving = true; el.click(); }
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("popstate", onPop);
    window.addEventListener("click", onClick, true); // capture: runs before React's link handler
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}
