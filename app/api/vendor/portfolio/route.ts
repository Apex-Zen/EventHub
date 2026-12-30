import { PORTFOLIO_PAGE_SIZE } from "@/lib/vendor-limits";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { authorizePortfolioStorage } from "@/lib/server/vendor-images";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireActiveVendorId } from "../services/validation";
import { imageOwner, imageRpc, saveImage } from "../image-mutations";

export async function POST(request: Request) {
  try {
    const owner = await imageOwner(request);
    const storage = await authorizePortfolioStorage(owner.vendorId);
    const portfolioId = crypto.randomUUID();
    const url = await saveImage(request, storage, async key =>
      await imageRpc(owner, "vendor_add_photo", { p_id: portfolioId, p_key: key }) === true);
    return apiOk({ photo: { portfolio_id: portfolioId, image_url: url, description: null } }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: Request) {
  try {
    const vendorId = await requireActiveVendorId(request);
    const params = new URL(request.url).searchParams;
    const offset = Number(params.get("offset") ?? 0);
    const limit = Number(params.get("limit") ?? PORTFOLIO_PAGE_SIZE);
    if ([...params.keys()].some(key => key !== "offset" && key !== "limit") ||
        !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(offset + limit) ||
        !Number.isInteger(limit) || limit < 1 || limit > PORTFOLIO_PAGE_SIZE) {
      throw new AppError("Invalid portfolio query.", 400, "VALIDATION_ERROR");
    }

    const client = await createServerSupabaseClient();
    // RLS also permits reading verified vendors. Restrict this view to the session.
    const { data, count, error } = await client.from("vendor_portfolio")
      .select("portfolio_id, vendor_id, image_url, description", { count: "exact" })
      .eq("vendor_id", vendorId)
      .order("created_at", { ascending: false })
      .order("portfolio_id", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error || !data || count === null || !Number.isSafeInteger(count) ||
        (!data.length && offset < count) || data.some(row => row.vendor_id !== vendorId)) {
      throw new AppError("Could not retrieve portfolio.", 500, "INTERNAL_ERROR");
    }

    const storage = await authorizePortfolioStorage(vendorId);
    const portfolio = await Promise.all(data.map(async row => ({
      portfolio_id: row.portfolio_id,
      description: row.description,
      image_url: await storage.sign(row.image_url),
    })));
    const next = offset + data.length;
    const response = apiOk({ portfolio, next_offset: next < count ? next : null });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
