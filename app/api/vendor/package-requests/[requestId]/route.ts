import { packageResponse } from "../shared";

type Context = { params: Promise<{ requestId: string }> };

export async function GET(request: Request, { params }: Context) {
  return packageResponse(request, (await params).requestId);
}

export async function PATCH(request: Request, { params }: Context) {
  return packageResponse(request, (await params).requestId, true);
}
