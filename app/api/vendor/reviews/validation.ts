import { AppError } from "@/lib/server/errors";
import { isRecord, requireUuid } from "@/lib/server/validation";

// Matches the recent review window in migration 018.
const RECENT_REVIEW_LIMIT = 20;

function invalid(): never {
  throw new AppError("Invalid review response.");
}

function count(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) invalid();
  return value;
}

// Validate the aggregate against the full histogram, never just the latest page.
export function parseReviews(data: unknown) {
  if (!isRecord(data) || !isRecord(data.summary) || !Array.isArray(data.recent_reviews)) invalid();
  const summary = data.summary;
  const total = count(summary.total_reviews);
  if (!isRecord(summary.rating_counts) || data.recent_reviews.length !== Math.min(total, RECENT_REVIEW_LIMIT)) invalid();
  const counts: Record<number, number> = {};
  let sum = 0;
  let points = 0;
  for (let stars = 1; stars <= 5; stars++) {
    const value = count(summary.rating_counts[stars]);
    counts[stars] = value;
    sum += value;
    points += stars * value;
  }
  const average = total ? Math.round(points * 100 / total) / 100 : null;
  const percentage = total ? Math.round(counts[5] * 10000 / total) / 100 : 0;
  if (sum !== total || summary.five_star_count !== counts[5] ||
      summary.average_rating !== average || summary.five_star_percentage !== percentage) invalid();

  const ids = new Set<string>();
  const remaining = { ...counts };
  let previous = Infinity;
  const recent = data.recent_reviews.map((row: unknown) => {
    if (!isRecord(row)) invalid();
    const { review_id, rating, created_at, client_name, event_name, comment } = row;
    try {
      requireUuid(review_id, "review_id");
    } catch {
      invalid();
    }
    if (typeof review_id !== "string" || ids.has(review_id) ||
        typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof client_name !== "string" || typeof created_at !== "string" ||
        !(event_name === null || typeof event_name === "string") ||
        !(comment === null || typeof comment === "string")) invalid();
    const time = Date.parse(created_at);
    if (!Number.isFinite(time) || time > previous || --remaining[rating] < 0) invalid();
    previous = time;
    ids.add(review_id);
    return { review_id, rating, created_at, client_name, event_name, comment };
  });

  return {
    summary: {
      total_reviews: total, average_rating: average, five_star_count: counts[5],
      five_star_percentage: percentage, rating_counts: counts,
    },
    recent_reviews: recent,
  };
}

export type VendorReviewData = ReturnType<typeof parseReviews>;
