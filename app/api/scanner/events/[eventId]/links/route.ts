import { scannerEndpoint } from "@/lib/server/gate-scanner";

export const GET = scannerEndpoint("assignments");
export const POST = scannerEndpoint("issue");
export const DELETE = scannerEndpoint("revoke");
