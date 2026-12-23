import { AppError } from "@/lib/server/errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function parseJsonBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (!isRecord(body)) {
      throw new AppError("Request body must be a JSON object.", 400, "INVALID_JSON");
    }
    return body;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Invalid JSON request body.", 400, "INVALID_JSON");
  }
}

export function requireNonEmptyString(
  value: unknown,
  fieldName: string,
  maxLength = 255,
): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(`${fieldName} is required.`, 400, "VALIDATION_ERROR");
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(
      `${fieldName} must be at most ${maxLength} characters.`,
      400,
      "VALIDATION_ERROR",
    );
  }
  return trimmed;
}

export function optionalString(
  value: unknown,
  fieldName: string,
  maxLength = 500,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new AppError(`${fieldName} must be a string.`, 400, "VALIDATION_ERROR");
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(
      `${fieldName} must be at most ${maxLength} characters.`,
      400,
      "VALIDATION_ERROR",
    );
  }
  return trimmed || null;
}

export function requireEmail(value: unknown): string {
  const email = requireNonEmptyString(value, "email", 255).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw new AppError("Please provide a valid email address.", 400, "VALIDATION_ERROR");
  }
  return email;
}

export function requireUuid(value: unknown, fieldName: string): string {
  const str = requireNonEmptyString(value, fieldName, 36);
  if (!UUID_RE.test(str)) {
    throw new AppError(`${fieldName} must be a valid UUID.`, 400, "VALIDATION_ERROR");
  }
  return str;
}

export function parsePagination(searchParams: URLSearchParams): {
  page: number;
  limit: number;
  offset: number;
} {
  const rawPage = Number(searchParams.get("page") ?? "1");
  const rawLimit = Number(searchParams.get("limit") ?? "20");
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1
      ? Math.min(rawLimit, 100)
      : 20;
  return { page, limit, offset: (page - 1) * limit };
}
