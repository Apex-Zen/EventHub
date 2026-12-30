import { QUERY_PAGE_SIZE } from "@/lib/vendor-limits";
import { apiOk } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseRule, pricingError, pricingResponse } from "./shared";

export function GET(request: Request) {
  return pricingResponse(request, async () => {
    const client = await createServerSupabaseClient();
    // Follow the Services API pattern so a capped result cannot silently drop rules.
    const rules = new Map<string, unknown>();
    let total: number | null = null;
    do {
      const offset = rules.size;
      const { data, error, count } = await client.rpc("vendor_pricing_rules", {}, { count: "exact" })
        .order("start_date")
        .order("end_date")
        .order("pricing_rule_id")
        .range(offset, offset + QUERY_PAGE_SIZE - 1);
      if (error) pricingError(error.code);
      if (!Array.isArray(data) || count === null || !Number.isSafeInteger(count)) pricingError();
      total ??= count;
      for (const row of data) rules.set(row.pricing_rule_id, row);
      if (count !== total || rules.size > total || rules.size !== offset + data.length ||
          (rules.size < total && !data.length)) pricingError();
    } while (rules.size < total);
    return apiOk({ rules: Array.from(rules.values()) });
  });
}

export function POST(request: Request) {
  return pricingResponse(request, async () => {
    const args = await parseRule(request);
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_create_pricing_rule", args);
    if (error) pricingError(error.code);
    if (typeof data !== "string" || !data) pricingError();
    return apiOk({ pricing_rule_id: data }, 201);
  });
}
