import type { MediaPurpose } from "@/api/types";

// Where each kind of picture is shown, and how wide it should be to look sharp there. The shapes
// follow the approved frames on the public site; a frame trims the edges, around the focal point.
export type Frame = { label: string; ratio: number };
export type Slot = { label: string; recommendedWidth: number; frames: Frame[] };

export const SLOTS: Record<MediaPurpose, Slot> = {
  hero: { label: "Home page banner", recommendedWidth: 2560, frames: [{ label: "Home page banner", ratio: 2560 / 1024 }] },
  event: {
    label: "Event picture",
    recommendedWidth: 1280,
    frames: [
      { label: "Events list and event page", ratio: 1 },
      { label: "Home page", ratio: 389 / 176 },
    ],
  },
  gallery: { label: "Gallery photo", recommendedWidth: 1600, frames: [{ label: "Gallery grid", ratio: 4 / 3 }] },
  board: { label: "Board portrait", recommendedWidth: 800, frames: [{ label: "Board portrait", ratio: 1 }] },
  avatar: { label: "Profile picture", recommendedWidth: 400, frames: [{ label: "Profile picture", ratio: 1 }] },
  sponsor: { label: "Sponsor or advert", recommendedWidth: 640, frames: [{ label: "Home page sponsors", ratio: 224 / 96 }] },
};

export function purposeFrom(value: string | undefined): MediaPurpose | null {
  return (Object.keys(SLOTS) as MediaPurpose[]).find((purpose) => purpose === value) ?? null;
}

// What the Images page offers. A member's own photo (avatar) is added from the member screens
// later, and an officer cannot list or upload one here.
export const LIBRARY_PURPOSES = (Object.keys(SLOTS) as MediaPurpose[]).filter((purpose) => purpose !== "avatar");
export function libraryPurposeFrom(value: string | undefined): MediaPurpose | null {
  return LIBRARY_PURPOSES.find((purpose) => purpose === value) ?? null;
}

// A photo narrower than the slot's recommended width is allowed but looks soft; it is never enlarged.
export function isTooSmall(purpose: MediaPurpose, width: number | null): boolean {
  return width !== null && width < SLOTS[purpose].recommendedWidth;
}

// How far from the middle a focal point is allowed to be typed: a percentage, 0 to 100.
export const toPercent = (fraction: number) => Math.round(Math.min(1, Math.max(0, fraction)) * 100);
export const toFraction = (percent: number) => Math.min(100, Math.max(0, percent)) / 100;
