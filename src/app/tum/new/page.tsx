import { Suspense } from "react";
import { StForm } from "../../st/new/StForm";
export const metadata = { title: "Buat Tambahan Uang Muka (TUM)" };
export default function Page() {
  return <Suspense><StForm mode="tum" /></Suspense>;
}
