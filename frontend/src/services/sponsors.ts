import type { Sponsor } from "@/api/types";
import { get } from "@/services/api";

// The businesses and sponsors the Home page features, in order. Empty when there are none.
export async function listSponsors(): Promise<Sponsor[]> {
  return (await get<Sponsor[]>("/sponsors")) ?? [];
}
