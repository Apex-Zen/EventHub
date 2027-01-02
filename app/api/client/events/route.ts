import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  optionalString,
  parseJsonBody,
  parsePagination,
  requireNonEmptyString,
  requireUuid,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const ALLOWED_VISIBILITIES = new Set(["private", "public"]);
const ALLOWED_CREATE_STATUSES = new Set(["draft", "submitted"]);
const ALLOWED_FILTER_STATUSES = new Set([
  "draft",
  "submitted",
  "planning",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const body = await parseJsonBody(request);
    const isManager = user.roles.includes("event_manager");

    // Clients always create events under their own client_id.
    // Event Managers may explicitly provide clientId.
    const targetClientId =
      isManager && body.clientId !== undefined
        ? requireUuid(body.clientId, "clientId")
        : user.client_id;

    if (!targetClientId) {
      throw new AppError(
        "Client profile is required to create an event.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const eventName = requireNonEmptyString(body.eventName, "eventName", 255);
    const eventType = requireNonEmptyString(body.eventType, "eventType", 100);

    const visibility =
      body.eventVisibility === undefined
        ? "private"
        : requireNonEmptyString(body.eventVisibility, "eventVisibility", 30).toLowerCase();
    if (!ALLOWED_VISIBILITIES.has(visibility)) {
      throw new AppError(
        "eventVisibility must be 'private' or 'public'.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const eventDate = requireNonEmptyString(body.eventDate, "eventDate", 10);
    if (!DATE_RE.test(eventDate)) {
      throw new AppError(
        "eventDate must be in YYYY-MM-DD format.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const startTime = optionalString(body.startTime, "startTime", 8) ?? null;
    const endTime = optionalString(body.endTime, "endTime", 8) ?? null;
    if (startTime && !TIME_RE.test(startTime)) {
      throw new AppError(
        "startTime must be in HH:MM or HH:MM:SS format.",
        400,
        "VALIDATION_ERROR",
      );
    }
    if (endTime && !TIME_RE.test(endTime)) {
      throw new AppError(
        "endTime must be in HH:MM or HH:MM:SS format.",
        400,
        "VALIDATION_ERROR",
      );
    }
    if (startTime && endTime && endTime <= startTime) {
      throw new AppError(
        "endTime must be after startTime.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const district = optionalString(body.district, "district", 100) ?? null;
    const venue = optionalString(body.venue, "venue", 500) ?? null;

    let expectedAttendees: number | null = null;
    if (body.expectedAttendees !== undefined && body.expectedAttendees !== null) {
      const val = Number(body.expectedAttendees);
      if (!Number.isInteger(val) || val < 0) {
        throw new AppError(
          "expectedAttendees must be a non-negative integer.",
          400,
          "VALIDATION_ERROR",
        );
      }
      expectedAttendees = val;
    }

    let totalBudget: number | null = null;
    if (body.totalBudget !== undefined && body.totalBudget !== null) {
      const val = Number(body.totalBudget);
      if (!Number.isFinite(val) || val < 0) {
        throw new AppError(
          "totalBudget must be a non-negative number.",
          400,
          "VALIDATION_ERROR",
        );
      }
      totalBudget = val;
    }

    const eventStatus =
      body.eventStatus === undefined
        ? "draft"
        : requireNonEmptyString(body.eventStatus, "eventStatus", 50).toLowerCase();
    if (!ALLOWED_CREATE_STATUSES.has(eventStatus)) {
      throw new AppError(
        "eventStatus must be 'draft' or 'submitted' when creating an event.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const admin = createAdminSupabaseClient();

    const { data: createdEvent, error: insertError } = await admin
      .from("events")
      .insert({
        client_id: targetClientId,
        event_name: eventName,
        event_type: eventType,
        event_visibility: visibility,
        event_date: eventDate,
        start_time: startTime,
        end_time: endTime,
        district,
        venue,
        expected_attendees: expectedAttendees,
        total_budget: totalBudget,
        event_status: eventStatus,
      })
      .select(
        "event_id, client_id, event_name, event_type, event_visibility, event_date, start_time, end_time, district, venue, expected_attendees, total_budget, event_status, created_at",
      )
      .single();

    if (insertError || !createdEvent) {
      console.error("[POST /api/client/events] insert error:", {
        code: insertError?.code,
        message: insertError?.message,
        details: insertError?.details,
        hint: insertError?.hint,
      });
      throw new AppError(
        `Failed to create event (${insertError?.code ?? "DB_ERROR"}: ${insertError?.message ?? "Unknown error"}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ event: createdEvent }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { searchParams } = new URL(request.url);
    const { page, limit, offset } = parsePagination(searchParams);
    const statusParam = searchParams.get("status")?.trim().toLowerCase() ?? null;
    const typeParam = searchParams.get("type")?.trim().toLowerCase() ?? null;

    if (typeParam && !ALLOWED_VISIBILITIES.has(typeParam)) {
      throw new AppError(
        "type filter must be 'private' or 'public'.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && !user.client_id) {
      throw new AppError("Client profile not found.", 404, "NOT_FOUND");
    }

    const admin = createAdminSupabaseClient();
    let query = admin
      .from("events")
      .select(
        "event_id, client_id, event_name, event_type, event_visibility, event_date, start_time, end_time, district, venue, expected_attendees, total_budget, event_status, created_at",
        { count: "exact" },
      )
      .order("event_date", { ascending: true })
      .range(offset, offset + limit - 1);

    // Strictly scope non-managers to their own client_id.
    if (!isManager && user.client_id) {
      query = query.eq("client_id", user.client_id);
    }

    if (typeParam) {
      query = query.eq("event_visibility", typeParam);
    }

    if (statusParam) {
      const today = new Date().toISOString().slice(0, 10);
      if (statusParam === "upcoming") {
        query = query
          .gte("event_date", today)
          .neq("event_status", "cancelled")
          .neq("event_status", "completed");
      } else if (statusParam === "past") {
        query = query.lt("event_date", today);
      } else if (ALLOWED_FILTER_STATUSES.has(statusParam)) {
        query = query.eq("event_status", statusParam);
      } else {
        throw new AppError("Invalid status filter.", 400, "VALIDATION_ERROR");
      }
    }

    const { data, count, error } = await query;
    if (error) {
      throw new AppError("Failed to retrieve events.", 500, "INTERNAL_ERROR");
    }

    return apiOk({
      events: data ?? [],
      pagination: {
        page,
        limit,
        total: count ?? 0,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
