"use client";

import Image from "next/image";
import { type DragEvent, useEffect, useId, useRef, useState } from "react";

export type Picture = { id: string; url: string; name: string; altText?: string | null };

const SPECS = [
  "JPEG, PNG ou WebP.",
  "Até 5 MB. Uma foto maior é reduzida antes de enviar (lado maior com 1920 px).",
  "No totem a foto aparece num cartão mais largo que alto e as bordas são cortadas: deixe o produto no centro.",
];

/**
 * The picture of an item or category (COM-187): a click-or-drop area with a
 * large preview, "Trocar foto", "Remover" and a gallery of photos already sent.
 * Posts `image` (the chosen id, empty for none) and `imageFile` (a new photo,
 * which the action uploads and puts in `image`).
 */
export function PhotoField({ current, images }: { current: string | null; images: Picture[] }) {
  const [chosen, setChosen] = useState<string | null>(current);
  const [preview, setPreview] = useState<string | null>(null);
  const [gallery, setGallery] = useState(false);
  const [tip, setTip] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tipId = useId();

  // A save re-renders with the saved photo; "Descartar" resets the form.
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setChosen(current);
    setPreview(null);
  }
  useEffect(() => {
    const form = fileRef.current?.form;
    if (!form) return;
    const reset = () => {
      setChosen(current);
      setPreview(null);
      setGallery(false);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [current]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const picked = images.find((i) => i.id === chosen) ?? null;
  const shownUrl = preview ?? picked?.url ?? null;
  const has = !!shownUrl;

  function takeFiles(files: FileList | null) {
    const file = files?.[0];
    const input = fileRef.current;
    if (!file || !input) return;
    if (input.files !== files) {
      const list = new DataTransfer();
      list.items.add(file);
      input.files = list.files;
    }
    setPreview(URL.createObjectURL(file));
    setGallery(false);
    // Tell the form something changed (the unsaved-changes bar listens to input).
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function clearFile() {
    if (fileRef.current) fileRef.current.value = "";
    setPreview(null);
  }

  function choose(id: string | null) {
    clearFile();
    setChosen(id);
    setGallery(false);
    fileRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    takeFiles(event.dataTransfer.files);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex items-center gap-2">
        <span className="text-sm font-semibold text-muted">Foto</span>
        <button
          type="button"
          aria-label="Especificações da foto"
          aria-expanded={tip}
          aria-controls={tipId}
          onClick={() => setTip((v) => !v)}
          onBlur={() => setTip(false)}
          className="flex size-6 items-center justify-center rounded-full border border-line text-xs font-bold text-muted hover:text-ink"
        >
          i
        </button>
        {tip && (
          <div
            id={tipId}
            role="tooltip"
            className="absolute top-8 left-0 z-10 w-72 rounded-[10px] bg-night p-3 text-xs leading-relaxed font-medium text-on-dark shadow-lg"
          >
            <ul className="flex list-disc flex-col gap-1 pl-4">
              {SPECS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <input type="hidden" name="image" value={preview ? "" : (chosen ?? "")} />
      <input
        ref={fileRef}
        name="imageFile"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => takeFiles(e.target.files)}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`flex flex-col gap-3 sm:flex-row sm:items-stretch ${over ? "rounded-[14px] ring-2 ring-detail" : ""}`}
      >
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={`group relative flex aspect-[4/3] w-full shrink-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-[14px] text-center transition-[background-color,border-color] sm:w-72 ${
            has ? "bg-wheat" : "border-2 border-dashed border-line bg-ground hover:border-detail hover:bg-hover"
          }`}
          aria-label={has ? "Foto escolhida: clique para trocar" : "Enviar foto"}
        >
          {has ? (
            <>
              <Image src={shownUrl} alt="" fill sizes="(min-width: 640px) 288px, 100vw" className="object-cover" unoptimized={!!preview} />
              {preview && (
                <span className="absolute top-2 left-2 rounded-full bg-butter px-2.5 py-0.5 text-xs font-bold text-detail-text">
                  Nova, salve para enviar
                </span>
              )}
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-8 fill-none stroke-current stroke-[1.7] text-muted">
                <path d="M4 16l4.5-4.5a2 2 0 012.8 0L16 16m-2-2l1.5-1.5a2 2 0 012.8 0L20 14M14 8h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="text-sm font-bold">Enviar foto</span>
              <span className="px-4 text-xs text-muted">Clique ou solte a foto aqui</span>
            </>
          )}
        </button>

        <div className="flex flex-wrap content-start gap-2 sm:flex-col sm:flex-nowrap">
          {has && (
            <button type="button" onClick={() => fileRef.current?.click()} className={secondary}>
              Trocar foto
            </button>
          )}
          {images.length > 0 && (
            <button type="button" aria-expanded={gallery} onClick={() => setGallery((v) => !v)} className={secondary}>
              {gallery ? "Fechar fotos enviadas" : "Escolher das enviadas"}
            </button>
          )}
          {has && (
            <button type="button" onClick={() => choose(null)} className={`${secondary} text-danger hover:bg-danger-bg`}>
              Remover
            </button>
          )}
        </div>
      </div>

      {gallery && (
        <ul aria-label="Fotos enviadas" className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
          {images.map((image) => {
            const on = !preview && image.id === chosen;
            const label = image.altText || image.name;
            return (
              <li key={image.id}>
                <button
                  type="button"
                  onClick={() => choose(image.id)}
                  aria-pressed={on}
                  aria-label={label}
                  title={label}
                  className={`relative block aspect-square w-full overflow-hidden rounded-[10px] bg-wheat ${
                    on ? "ring-3 ring-detail ring-offset-2" : "hover:opacity-85"
                  }`}
                >
                  <Image src={image.url} alt="" fill sizes="120px" className="object-cover" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const secondary =
  "h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold whitespace-nowrap text-ink transition-[transform,background-color] hover:bg-hover active:scale-[.98]";
