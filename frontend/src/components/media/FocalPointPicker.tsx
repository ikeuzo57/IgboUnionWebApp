"use client";

import { useRef, useState } from "react";

import type { MediaPurpose } from "@/api/types";
import { FIELD } from "@/components/auth/AuthCard";
import { ResponsiveImage, type ImageSize } from "@/components/media/ResponsiveImage";
import { SLOTS, toFraction, toPercent } from "@/content/media-slots";

type Props = {
  purpose: MediaPurpose;
  sizes: ImageSize[];
  width: number;
  height: number;
  alt: string;
  initial: { x: number; y: number };
  disabled?: boolean;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));

// Mark where the subject of a picture is. Click or drag on the picture, use the arrow keys on the
// marker, or type the two percentages: they are the form's fields (focal_x and focal_y). The
// frames below show at once how the public site will trim the picture around that point.
export function FocalPointPicker({ purpose, sizes, width, height, alt, initial, disabled = false }: Props) {
  const [point, setPoint] = useState(initial);
  const area = useRef<HTMLDivElement>(null);
  const x = toPercent(point.x);
  const y = toPercent(point.y);

  // The area has the picture's own shape, so a position on it is a position on the stored picture.
  function place(clientX: number, clientY: number) {
    const box = area.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    setPoint({ x: clamp((clientX - box.left) / box.width), y: clamp((clientY - box.top) / box.height) });
  }

  function key(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setPoint((current) => ({ x: clamp(current.x + move[0]), y: clamp(current.y + move[1]) }));
  }

  function typed(axis: "x" | "y", value: string) {
    const number = Number(value);
    if (value.trim() === "" || !Number.isFinite(number)) return;
    setPoint((current) => ({ ...current, [axis]: toFraction(number) }));
  }

  return (
    <div>
      <div
        ref={area}
        data-testid="focal-area"
        className={`relative touch-none select-none overflow-hidden rounded-lg border border-gray-300 ${disabled ? "" : "cursor-crosshair"}`}
        style={{ aspectRatio: width / height }}
        onPointerDown={(event) => {
          if (disabled) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          place(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (!disabled && event.buttons === 1) place(event.clientX, event.clientY);
        }}
      >
        <ResponsiveImage sizes={sizes} alt={alt} ratio={width / height} displayWidths="(min-width: 1024px) 640px, 100vw" />
        {disabled ? null : (
          <button
            type="button"
            aria-label={`Focal point, ${x} percent from the left and ${y} percent from the top. Use the arrow keys to move it.`}
            onKeyDown={key}
            className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-brand-green/40 shadow-[0_0_0_2px_rgba(0,0,0,0.6)] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-gold"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        )}
      </div>
      <p className="mt-1 text-xs text-muted">{disabled ? "The point the frames below are trimmed around." : "Click or drag on the picture to mark where its subject is. Frames trim the edges around this point."}</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
        <label className="block text-sm font-semibold">
          From the left (%)
          <input type="number" name="focal_x" min={0} max={100} step={1} value={x} disabled={disabled} onChange={(event) => typed("x", event.target.value)} className={FIELD} />
        </label>
        <label className="block text-sm font-semibold">
          From the top (%)
          <input type="number" name="focal_y" min={0} max={100} step={1} value={y} disabled={disabled} onChange={(event) => typed("y", event.target.value)} className={FIELD} />
        </label>
      </div>
      <div className="mt-4">
        <p className="text-sm font-semibold">How it will look</p>
        <div className="mt-2 flex flex-wrap items-start gap-4">
          {SLOTS[purpose].frames.map((frame) => (
            <figure key={frame.label} className={frame.ratio > 1.5 ? "min-w-0 flex-1 basis-60" : "w-40"}>
              <ResponsiveImage sizes={sizes} alt="" decorative ratio={frame.ratio} focal={point} displayWidths="(min-width: 640px) 320px, 100vw" className="rounded-lg" />
              <figcaption className="mt-1 text-xs text-muted">{frame.label}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
