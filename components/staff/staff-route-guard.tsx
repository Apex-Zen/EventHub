import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionUser } from "@/lib/server/auth";

export async function StaffRouteGuard({ children }: { children: ReactNode }) {
  const user=await getSessionUser();
  if(!user) redirect("/login");
  if(user.account_status!=="active" || !user.staff_id || user.staff_status!=="active" || !user.roles.includes("office_staff"))
    redirect("/login?error=account");
  return children;
}
