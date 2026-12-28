import { chatResponse } from "./shared";

export function GET(request: Request) {
  return chatResponse(request, "list");
}
