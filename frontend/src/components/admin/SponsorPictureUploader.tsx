"use client";

import { useTransition } from "react";

import { chooseLogo } from "@/app/admin/sponsors/actions";
import { ImageUploader } from "@/components/media/ImageUploader";

// Uploads a logo and, once it is ready, uses it for this sponsor at once.
export function SponsorPictureUploader({ id, version }: { id: string; version: string }) {
  const [pending, start] = useTransition();
  return (
    <div aria-busy={pending}>
      <ImageUploader
        purpose="sponsor"
        fixed
        heading="Upload a new logo"
        afterUpload={(asset) =>
          start(async () => {
            const form = new FormData();
            form.set("id", id);
            form.set("version", version);
            form.set("asset", asset);
            await chooseLogo(form);
          })
        }
      />
      {pending ? (
        <p role="status" className="mt-2 text-sm text-muted">
          Using the logo for this sponsor…
        </p>
      ) : null}
    </div>
  );
}
