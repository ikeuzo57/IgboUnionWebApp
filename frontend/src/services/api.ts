// Pages run on the server and call FastAPI over the private container network.
// The address is never sent to the browser.
function apiUrl(): string {
  const url = process.env.API_INTERNAL_URL;
  if (url) return url;
  // A missing address in a deployed container would make the web server call itself.
  if (process.env.NODE_ENV === "production") throw new Error("API_INTERNAL_URL is not set");
  return "http://localhost:8000";
}
const TIMEOUT_MS = 8000;
const UPLOAD_TIMEOUT_MS = 40_000;
// A large photo may wait for its turn (up to ten seconds) and take several seconds to process.
const PICTURE_TIMEOUT_MS = 60_000;

export class ApiError extends Error {
  constructor(readonly status: number | null) {
    super(status ? `API responded ${status}` : "API unreachable");
  }
}

export async function get<T>(path: string, params?: URLSearchParams, token?: string): Promise<T | null> {
  const url = `${apiUrl()}/api/v1${path}${params ? `?${params}` : ""}`;
  let response: Response;
  try {
    // Public data, but never reuse an answer: a draft that was just published must appear.
    response = await fetch(url, {
      cache: "no-store",
      // The bearer token is the visitor's own, sent only over the private network, never logged.
      headers: token ? { accept: "application/json", authorization: `Bearer ${token}` } : { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(null);
  }
  // 422 means the id was not a valid UUID: that is not an event either. 401 means the token was
  // not accepted, which the caller treats as "not signed in".
  if (response.status === 404 || response.status === 422 || response.status === 401) return null;
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}

// A change made as the signed-in person. Only the status comes back to the caller, which decides
// what to tell them; the body of a refusal is never shown.
export async function post(path: string, token: string, body?: unknown): Promise<number> {
  try {
    const response = await fetch(`${apiUrl()}/api/v1${path}`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", authorization: `Bearer ${token}`, "content-type": "application/json" },
      // The API refuses a request that does not say how long it is, so there is always a body.
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.status;
  } catch {
    throw new ApiError(null);
  }
}

// Like post, for the changes whose answer is needed: the status, and the body when it worked.
export async function postFor<T>(path: string, token: string, body: unknown, slow = false): Promise<{ status: number; data: T | null }> {
  // slow: a change that copies pictures between buckets, which takes a few seconds.
  return request<T>(path, token, JSON.stringify(body), "application/json", slow ? PICTURE_TIMEOUT_MS : TIMEOUT_MS);
}

// A file, sent as it is. It takes longer than other requests: the API stores it elsewhere.
export async function upload<T>(path: string, token: string, file: Blob): Promise<{ status: number; data: T | null }> {
  return request<T>(path, token, await file.arrayBuffer(), "application/octet-stream", UPLOAD_TIMEOUT_MS);
}

async function request<T>(path: string, token: string, body: BodyInit, type: string, timeout: number) {
  try {
    const response = await fetch(`${apiUrl()}/api/v1${path}`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", authorization: `Bearer ${token}`, "content-type": type },
      body,
      signal: AbortSignal.timeout(timeout),
    });
    return { status: response.status, data: response.ok ? ((await response.json()) as T) : null };
  } catch {
    throw new ApiError(null);
  }
}

// A private file read as the signed-in person (a stored picture size). Only the status, the type and
// the bytes come back; the caller decides what to pass on.
export async function getBytes(path: string, token: string, maxBytes: number): Promise<{ status: number; type: string | null; data: ArrayBuffer | null }> {
  try {
    const response = await fetch(`${apiUrl()}/api/v1${path}`, {
      cache: "no-store",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    if (!response.ok) return { status: response.status, type: null, data: null };
    const data = await response.arrayBuffer();
    return data.byteLength > maxBytes ? { status: 502, type: null, data: null } : { status: 200, type: response.headers.get("content-type"), data };
  } catch {
    throw new ApiError(null);
  }
}

// A picture sent as it is, with the retry key that makes a repeat of the same request harmless.
export async function sendPicture<T>(path: string, token: string, file: ArrayBuffer, retryKey: string): Promise<{ status: number; data: T | null }> {
  try {
    const response = await fetch(`${apiUrl()}/api/v1${path}`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "idempotency-key": retryKey },
      body: file,
      signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS),
    });
    return { status: response.status, data: response.ok ? ((await response.json()) as T) : null };
  } catch {
    throw new ApiError(null);
  }
}
