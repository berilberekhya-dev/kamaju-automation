import { isAdmin } from "@/lib/auth";
import { Login } from "./Login";
import { Dashboard } from "./Dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

export default async function Page() {
  return (await isAdmin()) ? <Dashboard /> : <Login />;
}
