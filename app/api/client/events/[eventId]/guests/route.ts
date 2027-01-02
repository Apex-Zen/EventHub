import { guestEndpoint } from "@/lib/server/guest-api";

export const GET = guestEndpoint("list");
export const POST = guestEndpoint("issue");
