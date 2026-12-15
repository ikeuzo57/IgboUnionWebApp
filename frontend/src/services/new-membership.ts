import type { NewMembershipInput } from "@/api/types";

export type NewMembershipResult = "sent" | "busy" | "invalid" | "failed";

// Runs in the browser, so it calls the same origin; Nginx routes /api to FastAPI.
export async function sendNewMembership(input: NewMembershipInput): Promise<NewMembershipResult> {
  let response: Response;
  try {
    response = await fetch("/api/v1/new_membership", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return "failed";
  }
  if (response.status === 202) return "sent";
  if (response.status === 429) return "busy";
  if (response.status === 422 || response.status === 413) return "invalid";
  return "failed";
}
