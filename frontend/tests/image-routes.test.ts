import { beforeEach, expect, test, vi } from "vitest";

const uploadImage = vi.fn();
const readSize = vi.fn();
const mayUpload = vi.fn();
vi.mock("@/services/admin-images", () => ({
  mayUpload: () => mayUpload(),
  uploadImage: (...args: unknown[]) => uploadImage(...args),
  readSize: (...args: unknown[]) => readSize(...args),
}));

import { GET } from "@/app/admin/images/file/[id]/[variant]/route";
import { POST } from "@/app/admin/images/upload/route";

const ID = "11111111-2222-3333-4444-555555555555";
const KEY = "0123456789abcdef0123456789abcdef";
const bytes = (length: number) => new Uint8Array(length).fill(7);

function upload(options: { body?: Uint8Array | null; headers?: Record<string, string>; query?: string; length?: number | null } = {}) {
  const body = options.body === undefined ? bytes(1000) : options.body;
  const headers: Record<string, string> = {
    host: "site.example.org",
    origin: "https://site.example.org",
    "content-type": "application/octet-stream",
    "idempotency-key": KEY,
    ...options.headers,
  };
  if (options.length !== null && body) headers["content-length"] = String(options.length ?? body.byteLength);
  return new Request(`https://site.example.org/admin/images/upload?${options.query ?? "purpose=event"}`, { method: "POST", headers, body: body as BodyInit | null, duplex: "half" } as RequestInit);
}

beforeEach(() => {
  vi.clearAllMocks();
  uploadImage.mockResolvedValue({ status: 201, data: { id: ID } });
  mayUpload.mockResolvedValue(true);
});

test("a picture from this site is passed on with its use and retry key, and only the new id comes back", async () => {
  const response = await POST(upload({ query: "purpose=hero" }));

  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ id: ID });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const [purpose, body, key] = uploadImage.mock.calls[0];
  expect(purpose).toBe("hero");
  expect((body as ArrayBuffer).byteLength).toBe(1000);
  expect(key).toBe(KEY);
});

test("a request from another site, or without an origin, is turned away before anything is read", async () => {
  for (const headers of [{ origin: "https://evil.example.com" }, { origin: "" }, { origin: "not a url" }]) {
    expect((await POST(upload({ headers }))).status).toBe(403);
  }
  // A made-up forwarded host cannot make another site's request count as this one's.
  expect((await POST(upload({ headers: { host: "site.example.org", "x-forwarded-host": "evil.example.com", origin: "https://evil.example.com" } }))).status).toBe(403);
  expect(uploadImage).not.toHaveBeenCalled();
});

test.each([
  ["a form", { "content-type": "multipart/form-data; boundary=x" }, 415],
  ["no type", { "content-type": "text/plain" }, 415],
])("%s is not accepted", async (_name, headers, status) => {
  expect((await POST(upload({ headers }))).status).toBe(status);
});

test.each([
  ["an unknown use", "purpose=logo", {}],
  ["no use", "", {}],
  ["a member's photo, which is not added here", "purpose=avatar", {}],
  ["no retry key", "purpose=event", { "idempotency-key": "" }],
  ["a short retry key", "purpose=event", { "idempotency-key": "short" }],
  ["a retry key with odd characters", "purpose=event", { "idempotency-key": "abc def/../ghi" }],
])("%s is refused", async (_name, query, headers) => {
  expect((await POST(upload({ query, headers }))).status).toBe(422);
  expect(uploadImage).not.toHaveBeenCalled();
});

test("a body that does not say how long it is, or says too much, is refused", async () => {
  expect((await POST(upload({ length: null }))).status).toBe(411);
  expect((await POST(upload({ length: 13 * 1024 * 1024 }))).status).toBe(413);
  expect(uploadImage).not.toHaveBeenCalled();
});

test("someone who may not upload is turned away before the picture is read", async () => {
  mayUpload.mockResolvedValue(false);
  const response = await POST(upload());
  expect(response.status).toBe(401);
  expect(uploadImage).not.toHaveBeenCalled();
  mayUpload.mockRejectedValue(new Error("down"));
  expect((await POST(upload())).status).toBe(401);
});

test("only a couple of pictures are read at once", async () => {
  const slow = () => {
    let finish!: () => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        finish = () => {
          controller.enqueue(bytes(10));
          controller.close();
        };
      },
    });
    const request = new Request("https://site.example.org/admin/images/upload?purpose=event", {
      method: "POST",
      headers: { host: "site.example.org", origin: "https://site.example.org", "content-type": "application/octet-stream", "idempotency-key": KEY, "content-length": "10" },
      body,
      duplex: "half",
    } as RequestInit);
    return { request, finish };
  };
  const first = slow();
  const second = slow();
  const one = POST(first.request);
  const two = POST(second.request);
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect((await POST(upload())).status).toBe(429);
  first.finish();
  second.finish();
  expect((await one).status).toBe(201);
  expect((await two).status).toBe(201);
  // A slot is free again afterwards.
  expect((await POST(upload())).status).toBe(201);
});

test("a body that is longer than it said is stopped as it arrives", async () => {
  const response = await POST(upload({ body: bytes(12 * 1024 * 1024 + 10), length: 100 }));
  expect(response.status).toBe(413);
  expect(uploadImage).not.toHaveBeenCalled();
});

test.each([401, 403, 409, 413, 415, 422, 429, 503])("what FastAPI answers (%i) is passed on without its words", async (status) => {
  uploadImage.mockResolvedValue({ status, data: null });
  const response = await POST(upload());
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({});
});

test("a retry that FastAPI recognises is passed on as success, and an unreachable API is a plain 503", async () => {
  uploadImage.mockResolvedValueOnce({ status: 200, data: { id: ID } });
  expect((await POST(upload())).status).toBe(200);
  uploadImage.mockRejectedValueOnce(new Error("down"));
  expect((await POST(upload())).status).toBe(503);
});

// --- private previews -----------------------------------------------------------------------------

const ask = (id = ID, variant = ID) => GET(new Request("https://site.example.org/x"), { params: Promise.resolve({ id, variant }) });

test("a private size is sent back as a picture that no shared cache may keep", async () => {
  readSize.mockResolvedValue({ status: 200, type: "image/webp", data: bytes(10).buffer });

  const response = await ask();

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  expect((await response.arrayBuffer()).byteLength).toBe(10);
});

test.each([
  [401, 401],
  [404, 404],
  [403, 404],
  [500, 503],
  [502, 503],
])("a size that FastAPI answered %i with is a plain %i, without a picture", async (answered, sent) => {
  readSize.mockResolvedValue({ status: answered, type: null, data: null });
  const response = await ask();
  expect(response.status).toBe(sent);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.text()).toBe("");
});

test("an unreachable API is a plain 503", async () => {
  readSize.mockRejectedValue(new Error("down"));
  expect((await ask()).status).toBe(503);
});
