import { chatResponse, type ChatContext } from "../../shared";

export function POST(request: Request, context: ChatContext) {
  return chatResponse(request, "messages", context);
}
