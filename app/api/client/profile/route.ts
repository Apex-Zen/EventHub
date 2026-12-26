import { profile } from "@/lib/server/dashboard";
export const GET = profile("client");
export const PATCH = profile("client", true);
