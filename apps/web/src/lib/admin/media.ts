import "server-only";

import { coreMediaApi } from "@/lib/core/client";

import { MAX_UPLOAD_BYTES } from "./photos";
import { AdminApiError, asOwner } from "./session";

/**
 * Uploads an image from a form field (uploadMedia) and returns the id of
 * the `IMAGE` entity it became, or null when the field is empty.
 */
export async function uploadImage(form: FormData, field: string): Promise<string | null> {
  return (await uploadAsset(form, field))?.id ?? null;
}

/**
 * Same upload, returning the picture's address: what the store's logo and the
 * kiosk's cover photo hold (`MediaAsset.url`). Every upload has a new one.
 */
export async function uploadImageUrl(form: FormData, field: string): Promise<string | null> {
  return (await uploadAsset(form, field))?.url ?? null;
}

async function uploadAsset(form: FormData, field: string) {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_UPLOAD_BYTES || !file.type.startsWith("image/")) {
    throw new AdminApiError("VALIDATION_FAILED", "imagem até 5 MB");
  }
  const body = new FormData();
  body.set("file", file, file.name);
  const asset = await asOwner((headers) =>
    coreMediaApi().POST("/v2/admin/media", {
      headers,
      // The generated type says `file: string` (binary); the multipart body is built here.
      body: {} as never,
      bodySerializer: () => body,
    }),
  );
  return asset;
}
