"use client";

import { useState } from "react";
import { ImagePlus, Link2, Loader2, X } from "lucide-react";
import { uploadMedia } from "@/components/audio/upload";
import { resizeImage } from "./image-field";
import { btn } from "./ui";
import { cn } from "cn";

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

/**
 * Course picture: drop a file on the box or click to choose one (resized to 1600 px in the browser,
 * stored as Media kind « image », shown through /api/course-image/<id>), or paste a link.
 * Sends `imageUrl` with the form.
 */
export function CourseImageField({ defaultValue }: { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  const [preview, setPreview] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [linkMode, setLinkMode] = useState(!!defaultValue && !defaultValue.startsWith("/api/course-image/"));

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (!ACCEPT.includes(file.type)) return setError("Choose a JPEG, PNG or WebP picture.");
    setBusy(true);
    try {
      const blob = await resizeImage(file, 1600);
      const id = await uploadMedia(blob, { kind: "image" });
      setValue(`/api/course-image/${id}`);
      setPreview(URL.createObjectURL(blob));
      setLinkMode(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setValue("");
    setPreview("");
  };

  return (
    <div className="grid content-start gap-1.5 sm:col-span-2 xl:col-span-1">
      <span className="text-sm font-semibold text-brand-deep">Image</span>
      <input type="hidden" name="imageUrl" value={value} />
      {preview ? (
        <div className="relative overflow-clip rounded-xl border border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob / signed URL, no image optimiser */}
          <img src={preview} alt="Course picture" className="aspect-video w-full object-cover" />
          <button type="button" className={cn(btn.icon, "absolute top-2 right-2 bg-card")} onClick={clear} aria-label="Remove the picture" title="Remove">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 text-center transition-colors",
          preview ? "py-3" : "py-8",
          over ? "border-primary bg-brand-soft" : "border-border bg-card hover:border-primary/50",
          busy && "pointer-events-none opacity-70",
        )}
      >
        {busy ? (
          <span className="flex items-center gap-2 text-sm font-semibold text-brand-deep" aria-live="polite">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Uploading the picture…
          </span>
        ) : (
          <>
            <ImagePlus className="size-6 text-primary" aria-hidden />
            <span className="text-sm font-semibold text-brand-deep">{preview ? "Drop another picture or click to replace" : "Drop a picture here or click to choose"}</span>
            <span className="text-xs text-muted-foreground">JPEG, PNG or WebP · landscape works best</span>
          </>
        )}
        <input type="file" accept={ACCEPT.join(",")} className="sr-only" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
      </label>
      {linkMode ? (
        <input
          type="url"
          aria-label="Image link"
          placeholder="https://…"
          value={value.startsWith("/api/course-image/") ? "" : value}
          onChange={(e) => {
            setValue(e.target.value);
            setPreview(e.target.value);
          }}
          className="h-10 rounded-lg border border-input bg-card px-3 text-sm"
        />
      ) : (
        <button type="button" className="flex w-fit items-center gap-1.5 text-xs font-semibold text-primary hover:underline" onClick={() => setLinkMode(true)}>
          <Link2 className="size-3.5" aria-hidden /> Or paste a link
        </button>
      )}
      {error ? <p className="text-sm font-semibold text-coral-dark">{error}</p> : <p className="text-xs text-muted-foreground">Optional: otherwise the programme photo.</p>}
    </div>
  );
}
