import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/server/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  // Finance also supports active office staff. API routes enforce specific permissions.
  const staff = user.roles.includes("office_staff") && user.staff_id && user.staff_status === "active";
  if (user.account_status !== "active" || (!user.roles.includes("event_manager") && !staff)) {
    redirect("/login?error=account");
  }
  return children;
}
