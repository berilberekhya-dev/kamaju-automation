import { isAdmin } from "@/lib/auth";
import { Login } from "../Login";
import { Detail } from "./Detail";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (await isAdmin()) ? <Detail code={code} /> : <Login />;
}
