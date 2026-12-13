import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";

import type { GallerySummary } from "@/api/types";
import { GalleryCard } from "@/components/gallery/GalleryCard";
import { PhotoViewer, type ViewerPhoto } from "@/components/gallery/PhotoViewer";

// jsdom has no modal dialog support, so stand in for the two methods the viewer calls.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  });
});
afterEach(cleanup);

const photos: ViewerPhoto[] = [
  { id: "1", src: "https://files.example.org/a.jpg", alt: "Dancers", caption: "Opening dance" },
  { id: "2", src: null, alt: "Food stall", caption: null },
  { id: "3", src: "https://files.example.org/c.jpg", alt: "Crowd", caption: null },
];

const album: GallerySummary = {
  id: "0b27e755-7aa5-530d-8125-2f2964535896",
  title: "New Yam Festival",
  category: "events",
  published_at: "2026-09-21T12:00:00Z",
  photo_count: 1,
  cover: null,
};

test("an album card links to the album and names its photo count", () => {
  render(<ul><GalleryCard gallery={album} src={null} /></ul>);

  const link = screen.getByRole("link", { name: "New Yam Festival, 1 photo" });
  expect(link.getAttribute("href")).toBe(`/gallery/${album.id}`);
});

test("every photo is a button that names its position and description", () => {
  render(<PhotoViewer photos={photos} />);

  expect(screen.getAllByRole("button", { name: /^Open photo/ })).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Open photo 2 of 3: Food stall" })).toBeDefined();
});

test("opening a photo shows it with its caption and position", () => {
  render(<PhotoViewer photos={photos} />);

  fireEvent.click(screen.getByRole("button", { name: /Open photo 1 of 3/ }));

  const dialog = screen.getByRole("dialog", { name: "Photo viewer", hidden: true });
  expect(dialog.querySelector("img")?.getAttribute("alt")).toBe("Dancers");
  expect(dialog.textContent).toContain("Opening dance");
  expect(dialog.textContent).toContain("1 / 3");
});

test("arrow keys and buttons move through the photos and wrap around", () => {
  render(<PhotoViewer photos={photos} />);
  fireEvent.click(screen.getByRole("button", { name: /Open photo 1 of 3/ }));
  const dialog = screen.getByRole("dialog", { name: "Photo viewer", hidden: true });

  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(dialog.textContent).toContain("2 / 3");
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  expect(dialog.textContent).toContain("3 / 3");
  fireEvent.click(screen.getByRole("button", { name: "Next photo", hidden: true }));
  expect(dialog.textContent).toContain("1 / 3");
});

test("a photo with no file shows its description instead", () => {
  render(<PhotoViewer photos={photos} />);

  fireEvent.click(screen.getByRole("button", { name: /Open photo 2 of 3/ }));

  const dialog = screen.getByRole("dialog", { name: "Photo viewer", hidden: true });
  expect(dialog.querySelector("img")).toBeNull();
  expect(screen.getByRole("img", { name: "Food stall", hidden: true })).toBeDefined();
});

test("the close button closes the viewer; a single photo has no arrows", () => {
  render(<PhotoViewer photos={photos.slice(0, 1)} />);
  fireEvent.click(screen.getByRole("button", { name: /Open photo 1 of 1/ }));

  expect(screen.queryByRole("button", { name: "Next photo", hidden: true })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Close viewer", hidden: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
