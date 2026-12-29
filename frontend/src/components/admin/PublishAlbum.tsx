"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { publishStep, unpublishStep, withdrawStep, type StepOutcome } from "@/app/admin/gallery/actions";
import { STEP_ERRORS } from "@/content/admin-gallery";

type Mode = "publish" | "unpublish" | "withdraw";
type Props = { id: string; version: string; mode: Mode; note?: string; label?: string };

const BUTTON = {
  publish: "rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60",
  unpublish: "rounded-md border border-brand-green px-4 py-2 font-semibold text-brand-green hover:bg-brand-green-soft disabled:opacity-60",
  withdraw: "rounded-md border border-brand-red px-4 py-2 font-semibold text-brand-red hover:bg-brand-red-soft disabled:opacity-60",
} as const;
const NAME = { publish: "Publish Album", unpublish: "Unpublish Album", withdraw: "Finish Removing Public Copies" } as const;
const DONE = { publish: "published", unpublish: "unpublished", withdraw: "copiesRemoved" } as const;
const UNREACHABLE: StepOutcome = { ok: false, error: "That could not be done. Please try again; it carries on where it stopped." };

// Publishing copies the photos' public sizes a few photos at a time, and taking an album down removes
// them the same way, so a big album is never one long request. The buttons carry on from where they
// stopped if a step fails, and the album is public only once every photo is ready. Once the first
// unpublish step has worked the album is already down, so pressing the button again only carries on
// removing the public copies.
export function PublishAlbum({ id, version, mode, note, label }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const down = useRef(false);

  async function run() {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("id", id);
    form.set("version", version);
    const first = mode === "publish" ? publishStep : mode === "unpublish" && !down.current ? unpublishStep : withdrawStep;
    const next = mode === "publish" ? publishStep : withdrawStep;
    let kept = 0;
    let result: StepOutcome = await first(form).catch(() => UNREACHABLE);
    if (result.ok && mode === "unpublish") down.current = true;
    // Publishing says how many photos are ready; taking down says how many are still to clear.
    while (result.ok && !result.done) {
      kept += result.filesLeft;
      setProgress(mode === "publish" ? `Publishing: ${result.total - result.remaining} of ${result.total} photos ready…` : `Removing public copies: ${result.remaining} photos left…`);
      result = await next(form).catch(() => UNREACHABLE);
    }
    setBusy(false);
    setProgress(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    kept += result.filesLeft;
    if (kept > 0) {
      // The album is down, but storage kept some files: say so instead of reporting success.
      setError(STEP_ERRORS.filesLeft);
      router.refresh();
      return;
    }
    router.push(`/admin/gallery/${id}?notice=${DONE[mode]}`);
    router.refresh();
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={run} disabled={busy} className={BUTTON[mode]}>
        {busy ? "Working…" : (label ?? NAME[mode])}
      </button>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      {progress ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {progress}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 rounded-md bg-brand-red-soft p-3 text-sm text-brand-red">
          {error}
        </p>
      ) : null}
    </div>
  );
}
