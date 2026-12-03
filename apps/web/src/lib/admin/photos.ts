// Photos sent from a back-office form. A phone photo has 3 to 12 MB, the Core
// API takes 5 and the Server Action stops at 6 with an error page, so a large
// one is made smaller in the browser before it is sent (COM-183).

/** Largest picture the Core API takes. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** A picture up to this size, in a format the Core API takes, goes as it is. */
const SEND_AS_IS_BYTES = 1024 * 1024;
/** Longest side after shrinking: the kiosk shows a photo at most 1080 px wide. */
const LONGEST_SIDE = 1920;
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp"]);

const CANNOT_OPEN = "Não consegui abrir essa foto. Envie em JPEG ou PNG.";
const TOO_LARGE = "Essa foto passa de 5 MB. Envie uma menor.";

/** The size that fits in `LONGEST_SIDE`, keeping the shape; never enlarges. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function shrink(file: File): Promise<File | null> {
  // Turned the way the phone was held: the saved copy has no EXIF to say it.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, fitPhoto(bitmap.width, bitmap.height));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // PNG and WebP may be transparent (a logo), which JPEG would paint black.
    const type = file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    if (!blob) return null;
    // Safari has no WebP encoder and answers with a PNG.
    const extension = blob.type.replace("image/", "").replace("jpeg", "jpg");
    return new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.${extension}`, { type: blob.type });
  } finally {
    bitmap.close();
  }
}

/**
 * Makes the large photos of `form` smaller, in place. Null when the form can be
 * sent; otherwise what to tell the owner about the photo that cannot.
 */
export async function shrinkPhotos(form: FormData): Promise<string | null> {
  for (const [name, value] of [...form.entries()]) {
    if (!(value instanceof File) || value.size === 0) continue;
    const accepted = ACCEPTED.has(value.type);
    if (accepted && value.size <= SEND_AS_IS_BYTES) continue;
    const smaller = await shrink(value).catch(() => null);
    if (!smaller && !accepted) return CANNOT_OPEN;
    const best = smaller && (!accepted || smaller.size < value.size) ? smaller : value;
    if (best.size > MAX_UPLOAD_BYTES) return smaller ? TOO_LARGE : CANNOT_OPEN;
    form.set(name, best, best.name);
  }
  return null;
}
