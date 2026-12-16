import { isAdmin } from "@/lib/auth";
import { Login } from "../Login";
import { Signatures } from "./Signatures";

export const dynamic = "force-dynamic";
export default async function Page() {
  return (await isAdmin()) ? <Signatures /> : <Login />;
}
