import { IMAGE_MAX_BYTES } from "@/content/admin-images";
import { libraryPurposeFrom } from "@/content/media-slots";
import { mayUpload, uploadImage } from "@/services/admin-images";

export const dynamic = "force-dynamic";

const RETRY_KEY = /^[A-Za-z0-9_-]{8,64}$/;
// Pictures being read at once. Each is held in memory (up to 12 MiB, twice while it is joined), and
// the planned server has 2 GB, so a few at a time is plenty for the people who upload.
const MAX_AT_ONCE = 2;
let reading = 0;

function answer(status: number, body: object = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

// A form on another site cannot send this: the browser adds Origin, and only this site's own
// pages may. Nginx passes the visitor's own Host header through. The sign-in cookie is also
// SameSite=Lax, so it is not sent from other sites at all.
function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// The body, counted as it arrives, so a request that lies about its size is still stopped.
async function readBounded(request: Request, limit: number): Promise<ArrayBuffer | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.byteLength;
  }
  return whole.buffer;
}

// The browser sends the picture here, as it is; this passes it to FastAPI as the signed-in person.
// The browser never holds the access token and never talks to FastAPI or Storage itself.
export async function POST(request: Request): Promise<Response> {
  if (!fromThisSite(request)) return answer(403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/octet-stream") return answer(415);
  const purpose = libraryPurposeFrom(new URL(request.url).searchParams.get("purpose") ?? undefined);
  const retryKey = request.headers.get("idempotency-key") ?? "";
  if (!purpose || !RETRY_KEY.test(retryKey)) return answer(422);
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return answer(411);
  if (declared > IMAGE_MAX_BYTES + 64 * 1024) return answer(413);
  // Someone who is not signed in as an officer who may upload is turned away before the picture
  // is read, so a made-up sign-in cookie cannot make the server hold large bodies in memory.
  if (!(await mayUpload().catch(() => null))) return answer(401);
  if (reading >= MAX_AT_ONCE) return answer(429);
  reading += 1;
  let body: ArrayBuffer | null;
  try {
    body = await readBounded(request, IMAGE_MAX_BYTES);
  } finally {
    reading -= 1;
  }
  if (!body) return answer(413);
  const { status, data } = await uploadImage(purpose, body, retryKey).catch(() => ({ status: 503, data: null }));
  // Only the new picture's id goes back; the browser then opens its page.
  return status === 200 || status === 201 ? answer(status, { id: data?.id }) : answer(status);
}
