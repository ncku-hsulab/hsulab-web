import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readOnlyRequest } from "@/app/read-only-request";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { contentImageLimits } from "@/features/rich-text/lib/content-images";
import { ContentImageError, contentImageFailure, storeContentImage } from "./content-images.server";

/**
 * Multipart upload of one image (`file`) for a rich-text body. Marked read-only so the page's
 * data is not reloaded mid-edit: nothing on the page changes until the body is saved.
 */
export const uploadContentImage = createServerFn({ method: "POST" })
  .middleware([readOnlyRequest])
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected form data");
    return data;
  })
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const file = data.get("file");
      if (!(file instanceof File)) throw new ContentImageError("INVALID");
      if (file.size > contentImageLimits.maxBytes) throw new ContentImageError("TOO_LARGE");
      const image = await storeContentImage(
        await currentIdentity(),
        Buffer.from(await file.arrayBuffer()),
      );
      return { ok: true as const, image };
    } catch (error) {
      return { ok: false as const, error: contentImageFailure(error) };
    }
  });
