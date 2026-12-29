import type { AdminSponsorDetail, AdminSponsorList, SponsorInput, SponsorSaved } from "@/api/types";
import { UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor } from "./api";
import { accessToken } from "./session";

export async function listAdminSponsors(): Promise<AdminSponsorList | null> {
  const token = await accessToken();
  return token ? get<AdminSponsorList>("/admin/sponsors", undefined, token) : null;
}

export async function getAdminSponsor(id: string): Promise<AdminSponsorDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<AdminSponsorDetail>(`/admin/sponsors/${id}`, undefined, token);
}

// Saving returns the API's status code and, when it worked, the saved sponsor's id. 401 means
// there is no session to act with.
type Saved = { status: number; data: SponsorSaved | null };

export async function createSponsor(sponsor: SponsorInput): Promise<Saved> {
  const token = await accessToken();
  return token ? postFor<SponsorSaved>("/admin/sponsors", token, sponsor) : { status: 401, data: null };
}

export async function updateSponsor(id: string, sponsor: SponsorInput & { version: string }): Promise<Saved> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  return UUID_SHAPE.test(id) ? postFor<SponsorSaved>(`/admin/sponsors/${id}`, token, sponsor) : { status: 404, data: null };
}

// Uses a logo from the image library for the sponsor (replacing any other). Returns the status.
export async function attachSponsorLogo(id: string, version: string, assetId: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id) || !UUID_SHAPE.test(assetId)) return 404;
  return (await postFor<SponsorSaved>(`/admin/sponsors/${id}/logo`, token, { version, asset_id: assetId })).status;
}

export async function changeSponsor(id: string, action: "publish" | "hide" | "logo/delete", version: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/sponsors/${id}/${action}`, token, { version });
}
