import { expect, test } from "vitest";

import { galleryHref, parseGalleryQuery } from "@/lib/gallery-query";

test("defaults", () => {
  expect(parseGalleryQuery({})).toEqual({ category: null, page: 1 });
});

test("accepts a known category and page", () => {
  expect(parseGalleryQuery({ category: "youth", page: "3" })).toEqual({ category: "youth", page: 3 });
});

test("nonsense falls back to the defaults", () => {
  expect(parseGalleryQuery({ category: "<script>", page: "-4" })).toEqual({ category: null, page: 1 });
  expect(parseGalleryQuery({ category: ["meetings", "x"], page: "abc" })).toEqual({ category: "meetings", page: 1 });
  expect(parseGalleryQuery({ page: "999999" }).page).toBe(500);
});

test("builds short addresses", () => {
  expect(galleryHref({})).toBe("/gallery");
  expect(galleryHref({ category: "events" })).toBe("/gallery?category=events");
  expect(galleryHref({ page: 2 }, { category: "youth", page: 1 })).toBe("/gallery?category=youth&page=2");
  expect(galleryHref({ category: null, page: 1 }, { category: "youth", page: 4 })).toBe("/gallery");
});
