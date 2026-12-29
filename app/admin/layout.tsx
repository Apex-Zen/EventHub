import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { requireAuth, requireRole, type SessionUser } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";

export default async function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  let user: SessionUser;
  try {
    user = await requireAuth();
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") {
      redirect("/login");
    }
    if (error instanceof AppError && error.code === "ACCOUNT_INACTIVE") {
      notFound();
    }
    throw error;
  }

  try {
    requireRole(user, "event_manager");
  } catch (error) {
    if (error instanceof AppError && error.code === "FORBIDDEN") {
      notFound();
    }
    throw error;
  }

  return children;
}
