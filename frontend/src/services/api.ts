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
export async function postFor<T>(path: string, token: string, body: unknown): Promise<{ status: number; data: T | null }> {
  return request<T>(path, token, JSON.stringify(body), "application/json", TIMEOUT_MS);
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
