"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2 } from "lucide-react";
import { userColor } from "@/lib/presence/userColor";

function initials(email: string): string {
  const name = email.split("@")[0] ?? email;
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

// Downscale + centre-crop to a 512px square JPEG, returned as bare base64 (no data: prefix).
function resizeToSquareB64(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode failed"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("no canvas"));
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "");
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function AvatarUpload({ email, initialUrl }: { email: string; initialUrl: string | null }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; }
    setBusy(true);
    setError(null);
    try {
      const imageB64 = await resizeToSquareB64(file);
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageB64, mime: "image/jpeg" }),
      });
      if (!res.ok) { setError("Upload failed — try a smaller image."); return; }
      const data = (await res.json()) as { avatarUrl: string | null };
      setUrl(data.avatarUrl ? `${data.avatarUrl}&t=${Date.now()}` : null);
      router.refresh(); // re-render the server layout so the nav avatar updates too
    } catch {
      setError("Couldn't process that image.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (res.ok) {
        setUrl(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label="Change profile photo"
        className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-full ring-2 ring-white disabled:opacity-60 dark:ring-neutral-900"
        style={url ? undefined : { backgroundColor: userColor(email) }}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Profile" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-white">{initials(email)}</span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-opacity group-hover:bg-black/40 group-hover:opacity-100">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
        </span>
      </button>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:border-cerion-accent/50 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200"
          >
            {busy ? "Uploading…" : url ? "Change photo" : "Upload photo"}
          </button>
          {url && !busy && (
            <button type="button" onClick={remove} className="rounded-lg px-2 py-1.5 text-sm font-medium text-neutral-500 transition-colors hover:text-red-600">
              Remove
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-neutral-400">JPG, PNG or WebP. Square works best.</p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>

      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onPick} className="hidden" />
    </div>
  );
}
