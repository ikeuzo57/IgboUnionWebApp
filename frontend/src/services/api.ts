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
