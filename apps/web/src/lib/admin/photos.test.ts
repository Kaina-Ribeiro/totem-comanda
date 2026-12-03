// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { fitPhoto, MAX_UPLOAD_BYTES, shrinkPhotos } from "./photos";

const MB = 1024 * 1024;
const photo = (bytes: number, type = "image/jpeg", name = "IMG_2034.jpg") =>
  new File([new Uint8Array(bytes)], name, { type });

function formWith(file: File) {
  const form = new FormData();
  form.set("name.pt", "Pastel de Carne");
  form.set("imageFile", file);
  return form;
}

/** jsdom has no canvas: the browser's decoder and encoder, with the bytes they answer. */
function fakeBrowser(encodedBytes: number, encodes = (type: string) => type) {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4032, height: 3024, close: vi.fn() })));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type) =>
    done(new Blob([new Uint8Array(encodedBytes)], { type: encodes(type ?? "image/png") })),
  );
  return drawImage;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fitPhoto", () => {
  it("fits the longest side in 1920 and keeps the shape", () => {
    expect(fitPhoto(4032, 3024)).toEqual({ width: 1920, height: 1440 });
    expect(fitPhoto(3024, 4032)).toEqual({ width: 1440, height: 1920 });
  });

  it("never enlarges", () => {
    expect(fitPhoto(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("shrinkPhotos (COM-183)", () => {
  it("sends a small photo, and a form with no photo, as they are", async () => {
    const small = photo(MB / 2);
    const form = formWith(small);
    expect(await shrinkPhotos(form)).toBeNull();
    expect((form.get("imageFile") as File).size).toBe(small.size);

    const empty = formWith(new File([], ""));
    expect(await shrinkPhotos(empty)).toBeNull();
    expect((empty.get("imageFile") as File).size).toBe(0);
  });

  it("makes a 12 MB phone photo smaller and keeps the other fields", async () => {
    const drawImage = fakeBrowser(MB / 2);
    const form = formWith(photo(12 * MB));
    expect(await shrinkPhotos(form)).toBeNull();
    const sent = form.get("imageFile") as File;
    expect([sent.size, sent.type, sent.name]).toEqual([MB / 2, "image/jpeg", "IMG_2034.jpg"]);
    expect(drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 1920, 1440]);
    expect(form.get("name.pt")).toBe("Pastel de Carne");
  });

  it("keeps the original when shrinking would make it larger", async () => {
    fakeBrowser(3 * MB);
    const form = formWith(photo(2 * MB));
    expect(await shrinkPhotos(form)).toBeNull();
    expect((form.get("imageFile") as File).size).toBe(2 * MB);
  });

  it("keeps a logo transparent, also where the browser has no WebP encoder", async () => {
    fakeBrowser(MB / 2);
    const form = formWith(photo(2 * MB, "image/png", "logo.png"));
    await shrinkPhotos(form);
    expect((form.get("imageFile") as File).name).toBe("logo.webp");

    fakeBrowser(MB / 2, () => "image/png");
    const safari = formWith(photo(2 * MB, "image/png", "logo.png"));
    await shrinkPhotos(safari);
    expect((safari.get("imageFile") as File).name).toBe("logo.png");
  });

  it("turns an iPhone HEIC into JPEG where the browser opens it, and says so where it does not", async () => {
    fakeBrowser(MB / 2);
    const form = formWith(photo(MB / 2, "image/heic", "IMG_1.HEIC"));
    expect(await shrinkPhotos(form)).toBeNull();
    expect((form.get("imageFile") as File).name).toBe("IMG_1.jpg");

    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("cannot decode")));
    expect(await shrinkPhotos(formWith(photo(MB / 2, "image/heic", "IMG_1.HEIC")))).toMatch("JPEG ou PNG");
  });

  it("never sends more than the Core API takes", async () => {
    fakeBrowser(MAX_UPLOAD_BYTES + 1);
    expect(await shrinkPhotos(formWith(photo(8 * MB)))).toMatch("5 MB");

    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("cannot decode")));
    expect(await shrinkPhotos(formWith(photo(8 * MB)))).toMatch("Não consegui abrir");
  });
});
