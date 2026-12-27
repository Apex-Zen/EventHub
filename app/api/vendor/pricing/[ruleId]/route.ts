import { apiOk } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { invalid, pricingError, pricingResponse } from "../shared";

export function PATCH(request: Request, { params }: { params: Promise<{ ruleId: string }> }) {
  return pricingResponse(request, async () => {
    const id = requireUuid((await params).ruleId, "ruleId");
    const body = await parseJsonBody(request);
    if (Object.keys(body).length !== 1 || typeof body.enabled !== "boolean") invalid();
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_set_pricing_rule_enabled", {
      p_pricing_rule_id: id, p_enabled: body.enabled,
    });
    if (error) pricingError(error.code);
    if (data !== body.enabled) pricingError();
    return apiOk({ pricing_rule_id: id, enabled: data });
  });
}
