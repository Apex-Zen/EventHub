import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { authorizePortfolioStorage } from "@/lib/server/vendor-images";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cleanup, imageOwner, imageRpc } from "../../image-mutations";

export async function DELETE(request: Request, context: { params: Promise<{ portfolioId: string }> }) {
  try {
    const owner = await imageOwner(request);
    const id = requireUuid((await context.params).portfolioId, "portfolio_id");
    const client = await createServerSupabaseClient();
    const { data, error } = await client.from("vendor_portfolio").select("image_url")
      .eq("vendor_id", owner.vendorId).eq("portfolio_id", id).maybeSingle();
    if (error) throw new AppError("Portfolio lookup failed.", 500, "INTERNAL_ERROR");
    if (!data) throw new AppError("Photo not found.", 404, "NOT_FOUND");
    const storage = await authorizePortfolioStorage(owner.vendorId);
    storage.requireOwnedKey(data.image_url);
    const deleted = await imageRpc(owner, "vendor_delete_photo", { p_id: id, p_key: data.image_url });
    if (deleted !== true) throw new AppError("Photo not found.", 404, "NOT_FOUND");
    return apiOk({ portfolio_id: id, deleted: true, cleanup_failed: !await cleanup(storage, data.image_url) });
  } catch (error) {
    return handleApiError(error);
  }
}
