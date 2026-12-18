import { Suspense } from "react";
import { StForm } from "./StForm";
export const metadata = { title: "Buat Surat Tugas" };
export default function Page() {
  return <Suspense><StForm /></Suspense>;
}
