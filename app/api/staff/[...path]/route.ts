import { staffRequest } from "@/lib/server/staff";

async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const response=await staffRequest(request, (await context.params).path);
  response.headers.set("Cache-Control","private, no-store");
  return response;
}

export { handle as GET, handle as POST, handle as PATCH };
