import { readSize } from "@/services/admin-images";

export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

// A private picture size for an officer's page. FastAPI decides who may see it; whatever it
// answers other than the picture is turned into a plain status, and nothing is kept by a cache.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; variant: string }> }): Promise<Response> {
  const { id, variant } = await params;
  const { status, data } = await readSize(id, variant).catch(() => ({ status: 503, data: null }));
  if (status !== 200 || !data) return new Response(null, { status: status === 401 || status === 404 ? status : status === 403 ? 404 : 503, headers: HEADERS });
  return new Response(data, { status: 200, headers: { ...HEADERS, "Content-Type": "image/webp" } });
}
