import { apiOk, handleApiError } from "@/lib/server/response";
import { authorizeAvatarStorage } from "@/lib/server/vendor-images";
import { cleanup, imageOwner, imageRpc, saveImage } from "../../image-mutations";

export async function PUT(request: Request) {
  try {
    const owner = await imageOwner(request);
    const storage = await authorizeAvatarStorage(owner.vendorId);
    const previous = owner.previous;
    const url = await saveImage(request, storage, async key =>
      await imageRpc(owner, "vendor_replace_avatar", { p_key: key, p_previous: previous }) === true);
    const managed = previous && !/^(https:\/\/|\/)/i.test(previous);
    return apiOk({ profile_image: url, cleanup_failed: !!managed && !await cleanup(storage, previous) });
  } catch (error) {
    return handleApiError(error);
  }
}
