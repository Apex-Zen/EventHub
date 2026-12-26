import { packageResponse } from "./shared";

export function GET(request: Request) {
  return packageResponse(request, null);
}
