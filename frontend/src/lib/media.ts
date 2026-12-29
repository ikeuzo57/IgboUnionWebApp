import type { PublicPictureSize } from "@/api/types";

// Turns a stored relative key into a file address. Runs on the server only: the base address
// (the public Storage bucket) comes from MEDIA_BASE_URL. Without it, or with a key that is
// not a plain relative path, there is no address and pages show a placeholder instead.
const KEY = /^[a-z0-9][a-z0-9_./-]*$/;

export function mediaUrl(storageKey: string): string | null {
  const base = process.env.MEDIA_BASE_URL;
  if (!base || !/^https?:\/\//.test(base) || !KEY.test(storageKey) || storageKey.includes("..")) return null;
  const path = storageKey.split("/").map(encodeURIComponent).join("/");
  return `${base.replace(/\/+$/, "")}/${path}`;
}

// The sizes of a published picture as addresses a page can use. A size whose key is not a plain
// relative path (or any size, when no base address is set) is left out.
export function publicSizes(picture: { sizes: PublicPictureSize[] }): { src: string; width: number }[] {
  return picture.sizes.flatMap((size) => {
    const src = mediaUrl(size.path);
    return src ? [{ src, width: size.width }] : [];
  });
}
