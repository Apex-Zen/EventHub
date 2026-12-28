import { chatResponse, type ChatContext } from "../../shared";

export function PATCH(request: Request, context: ChatContext) {
  return chatResponse(request, "read", context);
}
