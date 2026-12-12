import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { CATEGORY_FIELDS, EVENT_FIELDS, EVENT_PAGE_FIELDS, PUBLIC_STATS_FIELDS } from "@/api/types";

const contract = JSON.parse(readFileSync("src/api/openapi.json", "utf-8"));
const properties = (schema: string) => Object.keys(contract.components.schemas[schema].properties);

test.each([
  ["CategoryOut", CATEGORY_FIELDS],
  ["EventOut", EVENT_FIELDS],
  ["EventPage", EVENT_PAGE_FIELDS],
  ["PublicStats", PUBLIC_STATS_FIELDS],
])("%s matches the frontend types", (schema, fields) => {
  expect([...fields].sort()).toEqual(properties(schema).sort());
});

test("the endpoints the frontend calls exist", () => {
  expect(Object.keys(contract.paths)).toEqual(
    expect.arrayContaining(["/api/v1/events", "/api/v1/events/{event_id}", "/api/v1/event-categories", "/api/v1/stats"]),
  );
});
