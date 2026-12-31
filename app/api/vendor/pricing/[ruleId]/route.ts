import { apiOk } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { invalid, parseRule, pricingError, pricingResponse } from "../shared";

type Context = { params: Promise<{ ruleId: string }> };

export function PUT(request: Request, { params }: Context) {
  return pricingResponse(request, async () => {
    const id = requireUuid((await params).ruleId, "ruleId").toLowerCase();
    const args = await parseRule(request);
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_update_pricing_rule", {
      p_pricing_rule_id: id, ...args,
    });
    if (error) pricingError(error.code);
    if (data !== id) pricingError();
    return apiOk({ pricing_rule_id: data });
  });
}

export function DELETE(request: Request, { params }: Context) {
  return pricingResponse(request, async () => {
    const id = requireUuid((await params).ruleId, "ruleId").toLowerCase();
    if ((await request.arrayBuffer()).byteLength) invalid();
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_delete_pricing_rule", { p_pricing_rule_id: id });
    if (error) pricingError(error.code);
    if (data !== id) pricingError();
    return apiOk({ pricing_rule_id: data });
  });
}

export function PATCH(request: Request, { params }: Context) {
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
