import { Suspense } from "react";
import { StatusView } from "@/components/StatusView";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Suspense><StatusView type="deklarasi" code={code} /></Suspense>;
}
