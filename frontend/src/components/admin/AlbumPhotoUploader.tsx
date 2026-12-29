"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { addAlbumPhoto } from "@/app/admin/gallery/actions";
import { PHOTO_CONSENT, PHOTO_MAX_BYTES, PHOTO_NOTE, PHOTO_TYPES, UPLOAD_ERRORS } from "@/content/admin-gallery";
import { UPLOAD_ERRORS as IMAGE_ERRORS, UPLOAD_FAILED } from "@/content/admin-images";

type State = "waiting" | "uploading" | "adding" | "done" | "error";
type Row = { key: number; file: File; state: State; percent: number; error?: string; retryKey: string; asset?: string };

const TYPES = new Set(PHOTO_TYPES.split(","));
const newKey = () => crypto.randomUUID().replaceAll("-", "");
let counter = 0;
// The web server allows about forty form posts a minute after a burst, so after the first few
// photos each one waits until three seconds have passed since the one before started.
const BURST = 8;
const SPACING_MS = 3000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Sends one photo to this site's own upload address (never straight to FastAPI or Storage), with a
// retry key so a repeat never makes two copies. Resolves to the new picture's id, or an error.
function send(row: Row, onProgress: (percent: number) => void): Promise<{ id: string } | { error: string }> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/admin/images/upload?${new URLSearchParams({ purpose: "gallery" })}`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("Idempotency-Key", row.retryKey);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    const fail = (message: string) => resolve({ error: message });
    request.onerror = () => fail(UPLOAD_FAILED);
    request.ontimeout = () => fail(UPLOAD_FAILED);
    request.onload = () => {
      if (request.status === 200 || request.status === 201) {
        try {
          const { id } = JSON.parse(request.responseText) as { id?: string };
          if (id) return resolve({ id });
        } catch {
          // Falls through to the plain failure below.
        }
        return fail(UPLOAD_FAILED);
      }
      fail(IMAGE_ERRORS[request.status] ?? UPLOAD_FAILED);
    };
    request.send(row.file);
  });
}

// Choose several photos and send them one after another. Each goes into the image library (as a
// gallery photo) and into this album. A photo that fails stays in the list with the reason and can
// be tried again; the ones that worked are in the album.
export function AlbumPhotoUploader({ albumId, room }: { albumId: string; room: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  function choose(files: FileList | null) {
    if (!files) return;
    const added: Row[] = Array.from(files).map((file) => ({
      key: ++counter,
      file,
      state: !TYPES.has(file.type) || file.size > PHOTO_MAX_BYTES ? "error" : "waiting",
      percent: 0,
      retryKey: newKey(),
      error: !TYPES.has(file.type) ? UPLOAD_ERRORS.type : file.size > PHOTO_MAX_BYTES ? UPLOAD_ERRORS.size : undefined,
    }));
    setRows((current) => [...current, ...added]);
  }

  const change = (key: number, changes: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const drop = (key: number) => setRows((current) => current.filter((row) => row.key !== key));
  // A photo that was uploaded but not added (the album changed) is added again without uploading twice.
  const sendable = rows.filter((row) => row.state === "waiting" || (row.state === "error" && TYPES.has(row.file.type) && row.file.size <= PHOTO_MAX_BYTES));
  const tooMany = sendable.length > room;

  async function run() {
    setBusy(true);
    let tried = 0;
    let lastStart = 0;
    for (const row of sendable) {
      if (tried >= BURST) await sleep(Math.max(0, SPACING_MS - (Date.now() - lastStart)));
      tried += 1;
      lastStart = Date.now();
      let asset = row.asset;
      if (!asset) {
        change(row.key, { state: "uploading", percent: 0, error: undefined });
        const sent = await send(row, (percent) => change(row.key, { percent }));
        if ("error" in sent) {
          change(row.key, { state: "error", error: sent.error });
          continue;
        }
        asset = sent.id;
        change(row.key, { asset });
      }
      change(row.key, { state: "adding" });
      const form = new FormData();
      form.set("id", albumId);
      form.set("asset", asset);
      const result = await addAlbumPhoto(form).catch(() => ({ ok: false as const, error: UPLOAD_ERRORS.failed }));
      change(row.key, result.ok ? { state: "done" } : { state: "error", error: result.error });
    }
    setBusy(false);
    // The album page shows the photos that were added.
    router.refresh();
  }

  const done = rows.filter((row) => row.state === "done").length;
  return (
    <section aria-labelledby="add-photos" className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 id="add-photos" className="font-bold">
        Upload photos
      </h2>
      {room <= 0 ? (
        <p className="mt-2 text-muted">This album is full. Remove a photo to add another.</p>
      ) : (
        <>
          <label className="mt-3 block font-semibold">
            Choose photos (JPEG, PNG or WebP, up to 12 MB each; room for {room} more)
            <input type="file" multiple accept={PHOTO_TYPES} disabled={busy} onChange={(event) => { choose(event.currentTarget.files); event.currentTarget.value = ""; }} className="mt-1 block w-full text-sm" />
          </label>
          <p className="mt-1 text-xs text-muted">
            {PHOTO_CONSENT} {PHOTO_NOTE}
          </p>
          {rows.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rows.map((row) => (
                <li key={row.key} className="rounded-lg border border-gray-200 p-3">
                  <p className="break-all font-semibold">{row.file.name}</p>
                  {row.state === "uploading" ? (
                    <progress aria-label={`Uploading ${row.file.name}`} max={100} value={row.percent} className="mt-1 h-2 w-full" />
                  ) : null}
                  <p className="mt-1 text-xs text-muted" role={row.state === "error" ? "alert" : "status"}>
                    {row.state === "waiting" ? "Waiting" : null}
                    {row.state === "uploading" ? `Uploading… ${row.percent}%` : null}
                    {row.state === "adding" ? "Checking and adding to the album…" : null}
                    {row.state === "done" ? "Added to the album" : null}
                    {row.state === "error" ? <span className="text-brand-red">{row.error}</span> : null}
                  </p>
                  {row.state !== "done" && row.state !== "uploading" && row.state !== "adding" ? (
                    <button type="button" disabled={busy} onClick={() => drop(row.key)} className="mt-1 font-semibold text-brand-red underline">
                      Remove from the list
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {tooMany ? (
            <p role="alert" className="mt-3 text-brand-red">
              {sendable.length} photos are chosen but there is room for {room}. Remove some from the list.
            </p>
          ) : null}
          {sendable.length > 0 ? (
            <button type="button" onClick={run} disabled={busy || tooMany} className="mt-4 rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
              {busy ? "Working…" : `Upload ${sendable.length} ${sendable.length === 1 ? "Photo" : "Photos"}`}
            </button>
          ) : null}
          {done > 0 && !busy ? (
            <p role="status" className="mt-3">
              {done} {done === 1 ? "photo was" : "photos were"} added.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
