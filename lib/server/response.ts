import { NextResponse } from "next/server";
import { normalizeError, type ApiErrorCode } from "@/lib/server/errors";

export interface ApiSuccessBody<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: ApiErrorCode;
    message: string;
  };
}

export function apiOk<T>(data: T, status = 200) {
  return NextResponse.json<ApiSuccessBody<T>>(
    { success: true, data },
    { status },
  );
}

export function apiError(
  message: string,
  status = 400,
  code: ApiErrorCode = "BAD_REQUEST",
) {
  return NextResponse.json<ApiErrorBody>(
    { success: false, error: { code, message } },
    { status },
  );
}

export function handleApiError(error: unknown) {
  const normalized = normalizeError(error);
  return apiError(normalized.message, normalized.status, normalized.code);
}
