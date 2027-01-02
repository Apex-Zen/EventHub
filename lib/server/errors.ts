export type ApiErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "INVALID_JSON"
  | "UNAUTHENTICATED"
  | "ACCOUNT_INACTIVE"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;

  constructor(
    message: string,
    status = 500,
    code: ApiErrorCode = "INTERNAL_ERROR",
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export function normalizeError(error: unknown): {
  status: number;
  code: ApiErrorCode;
  message: string;
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
    };
  }

  console.error("[EventHub API Error]", error);
  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "An unexpected server error occurred.",
  };
}
