import type { PublicStats } from "@/api/types";
import { get } from "@/services/api";

export async function getPublicStats(): Promise<PublicStats> {
  const stats = await get<PublicStats>("/stats");
  if (!stats) throw new Error("Stats endpoint not found");
  return stats;
}
