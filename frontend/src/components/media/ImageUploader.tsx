"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { MediaPurpose } from "@/api/types";
import { FIELD } from "@/components/auth/AuthCard";
import { IMAGE_CONSENT, IMAGE_MAX_BYTES, IMAGE_TYPES, UPLOAD_ERRORS, UPLOAD_FAILED, UPLOAD_SIZE, UPLOAD_TYPE } from "@/content/admin-images";
import { LIBRARY_PURPOSES, SLOTS } from "@/content/media-slots";

const TYPES = new Set(IMAGE_TYPES.split(","));
const newKey = () => crypto.randomUUID().replaceAll("-", "");

// Choose a picture and its use, watch it go up, then land on its page to mark the focal point and
// write its description (kept out of the upload address, which is written to server logs).
// The picture goes to this site's own upload address, never straight to FastAPI or Storage. The
// retry key stays the same while the same picture is retried, so a repeat never makes two copies.
// With afterUpload the picture is handed on (for a form that uses it) instead of opening its page,
// and with fixed the use cannot be changed, as when the form already says what it is for.
type Props = { purpose: MediaPurpose | null; fixed?: boolean; afterUpload?: (id: string) => void; heading?: string };

export function ImageUploader({ purpose: initial, fixed = false, afterUpload, heading = "Add a picture" }: Props) {
  const router = useRouter();
  const [purpose, setPurpose] = useState<MediaPurpose>(initial ?? "event");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const retryKey = useRef(newKey());
  const busy = percent !== null;

  function choose(chosen: File | null) {
    retryKey.current = newKey();
    setError(null);
    if (chosen && !TYPES.has(chosen.type)) {
      setFile(null);
      setError(UPLOAD_TYPE);
    } else if (chosen && chosen.size > IMAGE_MAX_BYTES) {
      setFile(null);
      setError(UPLOAD_SIZE);
    } else {
      setFile(chosen);
    }
  }

  function send() {
    if (!file || busy) return;
    setError(null);
    setPercent(0);
    setProcessing(false);
    const params = new URLSearchParams({ purpose });
    const request = new XMLHttpRequest();
    request.open("POST", `/admin/images/upload?${params}`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("Idempotency-Key", retryKey.current);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) setPercent(Math.round((event.loaded / event.total) * 100));
    };
    request.upload.onload = () => setProcessing(true);
    const stop = (message: string) => {
      setPercent(null);
      setProcessing(false);
      setError(message);
    };
    request.onerror = () => stop(UPLOAD_FAILED);
    request.ontimeout = () => stop(UPLOAD_FAILED);
    request.onload = () => {
      if (request.status === 200 || request.status === 201) {
        try {
          const { id } = JSON.parse(request.responseText) as { id?: string };
          if (id) {
            if (afterUpload) {
              setPercent(null);
              setProcessing(false);
              setFile(null);
              afterUpload(id);
            } else {
              router.push(`/admin/images/${id}?notice=uploaded`);
            }
            return;
          }
        } catch {
          // Falls through to the plain failure below.
        }
        stop(UPLOAD_FAILED);
        return;
      }
      stop(UPLOAD_ERRORS[request.status] ?? UPLOAD_FAILED);
    };
    request.send(file);
  }

  return (
    <section aria-labelledby="add-image" className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 id="add-image" className="font-bold">
        {heading}
      </h2>
      {fixed ? (
        <p className="mt-1 text-xs text-muted">Looks best at {SLOTS[purpose].recommendedWidth} pixels wide or more. It is never enlarged.</p>
      ) : (
        <div className="mt-3 sm:max-w-md">
          <label className="block font-semibold">
            Where will it be used?
            <select value={purpose} disabled={busy} onChange={(event) => { retryKey.current = newKey(); setPurpose(event.target.value as MediaPurpose); }} className={FIELD}>
              {LIBRARY_PURPOSES.map((value) => (
                <option key={value} value={value}>
                  {SLOTS[value].label}
                </option>
              ))}
            </select>
            <span className="block text-xs font-normal text-muted">Looks best at {SLOTS[purpose].recommendedWidth} pixels wide or more. It is never enlarged.</span>
          </label>
        </div>
      )}
      <label className="mt-3 block font-semibold">
        Choose a picture (JPEG, PNG or WebP, up to 12 MB)
        <input type="file" accept={IMAGE_TYPES} disabled={busy} onChange={(event) => choose(event.currentTarget.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
      </label>
      <p className="mt-1 text-xs text-muted">{IMAGE_CONSENT}</p>
      {error ? (
        <p role="alert" className="mt-3 text-brand-red">
          {error}
        </p>
      ) : null}
      {busy ? (
        <div className="mt-3" role="status">
          <progress aria-label="Upload progress" max={100} value={processing ? 100 : (percent ?? 0)} className="h-2 w-full" />
          <p className="mt-1 text-xs text-muted">{processing ? "Checking and preparing the picture…" : `Uploading… ${percent}%`}</p>
        </div>
      ) : null}
      <button type="button" onClick={send} disabled={!file || busy} className="mt-4 rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {busy ? "Uploading…" : "Upload Picture"}
      </button>
    </section>
  );
}
