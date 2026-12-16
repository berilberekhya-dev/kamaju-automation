import { Suspense } from "react";
import { DeklarasiForm } from "./DeklarasiForm";
export const metadata = { title: "Buat Deklarasi" };
export default function Page() {
  return <Suspense><DeklarasiForm /></Suspense>;
}
