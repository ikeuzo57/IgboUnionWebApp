"use client";

import { useRef, useState } from "react";

import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/icons";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import type { ImageSize } from "@/components/media/ResponsiveImage";

export type ViewerPhoto = { id: string; src: string | null; thumb?: string | null; sizes?: ImageSize[]; focal?: { x: number; y: number }; alt: string; caption: string | null };

// The sizes of a library photo, smallest first, as a srcset; the largest stands in for src.
const offered = (photo: ViewerPhoto) => [...(photo.sizes ?? [])].sort((a, b) => a.width - b.width);

// The grid of an album, and a full-size viewer. The viewer is a native modal dialog, so the
// browser keeps keyboard focus inside it, closes it on Escape and returns focus to the photo
// that opened it. Left and right arrow keys move between photos.
export function PhotoViewer({ photos }: { photos: ViewerPhoto[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const photo = photos[index];

  const open = (i: number) => {
    setIndex(i);
    dialog.current?.showModal();
  };
  const step = (direction: 1 | -1) => setIndex((i) => (i + direction + photos.length) % photos.length);

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => open(i)}
              aria-label={`Open photo ${i + 1} of ${photos.length}${p.alt ? `: ${p.alt}` : ""}`}
              className="block w-full overflow-hidden rounded-lg"
            >
              <PhotoTile src={p.thumb ?? p.src} sizes={p.sizes} focal={p.focal} displayWidths="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" className="aspect-[3/2] w-full transition-transform hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        aria-label="Photo viewer"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") step(-1);
          if (event.key === "ArrowRight") step(1);
        }}
        onClick={(event) => {
          // A click on the dark backdrop (the dialog itself) closes it.
          if (event.target === dialog.current) dialog.current?.close();
        }}
        className="m-auto w-[min(96vw,64rem)] rounded-xl bg-black p-0 text-white backdrop:bg-black/80"
      >
        {photo ? (
          <figure>
            {offered(photo).length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element -- the sizes are already made; Next's optimizer would resize them again
              <img
                src={offered(photo).at(-1)?.src}
                srcSet={offered(photo).map((size) => `${size.src} ${size.width}w`).join(", ")}
                sizes="(min-width: 1024px) 1024px, 96vw"
                alt={photo.alt}
                className="max-h-[75vh] w-full object-contain"
              />
            ) : photo.src ? (
              // eslint-disable-next-line @next/next/no-img-element -- files are served from the public bucket as they are
              <img src={photo.src} alt={photo.alt} className="max-h-[75vh] w-full object-contain" />
            ) : (
              <div role="img" aria-label={photo.alt} className="flex h-[50vh] items-center justify-center p-6 text-center text-white/80">
                {photo.alt}
              </div>
            )}
            <figcaption className="flex items-center justify-between gap-4 p-4 text-sm">
              <span>{photo.caption ?? photo.alt}</span>
              <span aria-live="polite" className="shrink-0 text-white/70">
                {index + 1} / {photos.length}
              </span>
            </figcaption>
          </figure>
        ) : null}
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close viewer"
          className="absolute right-3 top-3 rounded-full bg-white/90 p-2 text-black"
        >
          <CloseIcon />
        </button>
        {photos.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-black"
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-black"
            >
              <ChevronRightIcon />
            </button>
          </>
        ) : null}
      </dialog>
    </>
  );
}
