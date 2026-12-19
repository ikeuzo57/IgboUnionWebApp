import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import {
  NEW_MEMBERSHIP_FIELDS,
  NEW_MEMBERSHIP_LIMITS,
  CATEGORY_FIELDS,
  CONTACT_FIELDS,
  CONTACT_LIMITS,
  EVENT_FIELDS,
  EVENT_PAGE_FIELDS,
  GALLERY_CATEGORIES,
  GALLERY_DETAIL_FIELDS,
  GALLERY_PAGE_FIELDS,
  GALLERY_SUMMARY_FIELDS,
  HEARD_ABOUT,
  PHOTO_FIELDS,
  PUBLIC_STATS_FIELDS,
  ME_FIELDS,
} from "@/api/types";

const contract = JSON.parse(readFileSync("src/api/openapi.json", "utf-8"));
const properties = (schema: string) => Object.keys(contract.components.schemas[schema].properties);

test.each([
  ["CategoryOut", CATEGORY_FIELDS],
  ["EventOut", EVENT_FIELDS],
  ["EventPage", EVENT_PAGE_FIELDS],
  ["PublicStats", PUBLIC_STATS_FIELDS],
  ["PhotoOut", PHOTO_FIELDS],
  ["GallerySummary", GALLERY_SUMMARY_FIELDS],
  ["GalleryPage", GALLERY_PAGE_FIELDS],
  ["GalleryDetail", GALLERY_DETAIL_FIELDS],
  ["ContactIn", CONTACT_FIELDS],
  ["NewMembershipIn", NEW_MEMBERSHIP_FIELDS],
  ["MeOut", ME_FIELDS],
])("%s matches the frontend types", (schema, fields) => {
  expect([...fields].sort()).toEqual(properties(schema).sort());
});

test("the endpoints the frontend calls exist", () => {
  expect(Object.keys(contract.paths)).toEqual(
    expect.arrayContaining(["/api/v1/events", "/api/v1/events/{event_id}", "/api/v1/event-categories", "/api/v1/stats", "/api/v1/galleries", "/api/v1/galleries/{gallery_id}", "/api/v1/contact", "/api/v1/new_membership", "/api/v1/me"]),
  );
});

test("gallery categories match the API", () => {
  expect(GALLERY_CATEGORIES.map((c) => c.value).sort()).toEqual([...contract.components.schemas.GalleryCategory.enum].sort());
});

test("contact limits match the API", () => {
  const fields = contract.components.schemas.ContactIn.properties;
  for (const [name, max] of Object.entries(CONTACT_LIMITS)) {
    expect(fields[name].maxLength).toBe(max);
  }
});

test("application limits match the API", () => {
  const fields = contract.components.schemas.NewMembershipIn.properties;
  for (const [name, max] of Object.entries(NEW_MEMBERSHIP_LIMITS)) {
    expect(fields[name].maxLength).toBe(max);
  }
});

test("application answers match the API", () => {
  expect([...HEARD_ABOUT].sort()).toEqual([...contract.components.schemas.NewMembershipIn.properties.heard_about.enum].sort());
});
