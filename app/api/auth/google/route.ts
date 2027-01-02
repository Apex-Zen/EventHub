import { NextResponse } from "next/server";
import { google } from "@/lib/server/account";

export async function GET(request: Request) {
  const response = await google(request);
  if (response.status === 303) {
    // A form preference only. The server resolves existing roles from the database.
    const role = new URL(request.url).searchParams.get("role");
    response.headers.append("Set-Cookie", "eventhub_join=" + (role === "Vendor" ? "Vendor" : "Client") +
      "; Path=/signup; Max-Age=600; HttpOnly; SameSite=Lax");
    return response;
  }
  return NextResponse.redirect(new URL("/login?error=google", process.env.APP_ORIGIN || "http://localhost:3000"), 303);
}
