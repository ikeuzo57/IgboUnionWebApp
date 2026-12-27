"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PHOTO_ALT_MAX, PHOTO_CAPTION_MAX } from "@/api/types";
import { uploadAlbumPhoto } from "@/app/admin/gallery/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { PHOTO_CONSENT, PHOTO_DESCRIPTION_HELP, PHOTO_MAX_BYTES, PHOTO_TYPES, UPLOAD_ERRORS } from "@/content/admin-gallery";

type Row = { key: number; file: File; alt: string; caption: string; error?: string };

const TYPES = new Set(PHOTO_TYPES.split(","));
let counter = 0;
// The web server allows about twenty form posts a minute after a burst of ten, so after the first
// few photos each one waits until three seconds have passed since the one before started.
const BURST = 8;
const SPACING_MS = 3000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Choose several photos, describe each, and send them one at a time. A photo that fails stays in
// the list with the reason; the ones that worked are in the album.
export function PhotoUploader({ albumId, albumTitle, room }: { albumId: string; albumTitle: string; room: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  function choose(files: FileList | null) {
    if (!files) return;
    const added: Row[] = Array.from(files).map((file) => ({
      key: ++counter,
      file,
      alt: albumTitle,
      caption: "",
      error: !TYPES.has(file.type) ? UPLOAD_ERRORS.type : file.size > PHOTO_MAX_BYTES ? UPLOAD_ERRORS.size : undefined,
    }));
    setRows((current) => [...current, ...added]);
    setDone(null);
  }

  const change = (key: number, changes: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const drop = (key: number) => setRows((current) => current.filter((row) => row.key !== key));
  const sendable = rows.filter((row) => !row.error || row.error === UPLOAD_ERRORS.failed);
  const tooMany = sendable.length > room;

  async function send() {
    setBusy(true);
    let sent = 0;
    let tried = 0;
    let lastStart = 0;
    for (const row of sendable) {
      if (!row.alt.trim()) {
        change(row.key, { error: UPLOAD_ERRORS.description });
        continue;
      }
      if (tried >= BURST) await sleep(Math.max(0, SPACING_MS - (Date.now() - lastStart)));
      tried += 1;
      lastStart = Date.now();
      const form = new FormData();
      form.set("id", albumId);
      form.set("photo", row.file);
      form.set("alt_text", row.alt);
      form.set("caption", row.caption);
      const result = await uploadAlbumPhoto(form).catch(() => ({ ok: false as const, error: UPLOAD_ERRORS.failed }));
      if (result.ok) {
        sent += 1;
        drop(row.key);
      } else {
        change(row.key, { error: result.error });
      }
    }
    setBusy(false);
    setDone(sent);
    // The album page shows the photos that were saved.
    router.refresh();
  }

  return (
    <section aria-labelledby="add-photos" className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 id="add-photos" className="font-bold">
        Add photos
      </h2>
      {room <= 0 ? (
        <p className="mt-2 text-muted">This album is full. Remove a photo to add another.</p>
      ) : (
        <>
          <label className="mt-3 block font-semibold">
            Choose photos (JPEG, PNG or WebP, up to 5 MB each; room for {room} more)
            <input type="file" multiple accept={PHOTO_TYPES} disabled={busy} onChange={(event) => { choose(event.currentTarget.files); event.currentTarget.value = ""; }} className="mt-1 block w-full text-sm" />
          </label>
          <p className="mt-1 text-xs text-muted">{PHOTO_CONSENT}</p>
          {rows.length > 0 ? (
            <ul className="mt-4 space-y-4">
              {rows.map((row) => (
                <li key={row.key} className="rounded-lg border border-gray-200 p-3">
                  <p className="break-all font-semibold">{row.file.name}</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="block font-semibold">
                      Description
                      <input value={row.alt} maxLength={PHOTO_ALT_MAX} disabled={busy} onChange={(event) => change(row.key, { alt: event.target.value })} className={FIELD} />
                      <span className="block text-xs font-normal text-muted">{PHOTO_DESCRIPTION_HELP}</span>
                    </label>
                    <label className="block font-semibold">
                      Caption (optional)
                      <input value={row.caption} maxLength={PHOTO_CAPTION_MAX} disabled={busy} onChange={(event) => change(row.key, { caption: event.target.value })} className={FIELD} />
                    </label>
                  </div>
                  {row.error ? (
                    <p role="alert" className="mt-2 text-brand-red">
                      {row.error}
                    </p>
                  ) : null}
                  <button type="button" disabled={busy} onClick={() => drop(row.key)} className="mt-2 font-semibold text-brand-red underline">
                    Remove from the list
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {tooMany ? (
            <p role="alert" className="mt-3 text-brand-red">
              {sendable.length} photos are chosen but there is room for {room}. Remove some from the list.
            </p>
          ) : null}
          {rows.length > 0 ? (
            <button type="button" onClick={send} disabled={busy || sendable.length === 0 || tooMany} className="mt-4 rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
              {busy ? "Uploading…" : `Upload ${sendable.length} ${sendable.length === 1 ? "Photo" : "Photos"}`}
            </button>
          ) : null}
          {done !== null && done > 0 ? (
            <p role="status" className="mt-3">
              {done} {done === 1 ? "photo was" : "photos were"} added.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
