"use client";

import { useTransition } from "react";

import { choosePicture } from "@/app/admin/events/actions";
import { ImageUploader } from "@/components/media/ImageUploader";

// Uploads a picture for events and, once it is ready, uses it for this event at once.
export function EventPictureUploader({ id, version }: { id: string; version: string }) {
  const [pending, start] = useTransition();
  return (
    <div aria-busy={pending}>
      <ImageUploader
        purpose="event"
        fixed
        heading="Upload a new picture"
        afterUpload={(asset) =>
          start(async () => {
            const form = new FormData();
            form.set("id", id);
            form.set("version", version);
            form.set("asset", asset);
            await choosePicture(form);
          })
        }
      />
      {pending ? (
        <p role="status" className="mt-2 text-sm text-muted">
          Using the picture for this event…
        </p>
      ) : null}
    </div>
  );
}
