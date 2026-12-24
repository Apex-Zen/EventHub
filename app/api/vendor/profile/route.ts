import { profile } from "@/lib/server/dashboard";
export const GET = profile("vendor");
export const PATCH = profile("vendor", true);
