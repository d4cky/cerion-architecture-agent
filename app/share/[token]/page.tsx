import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { SharedProject } from "@/app/api/share/[token]/route";
import ShareGallery from "./ShareGallery";

export const dynamic = "force-dynamic";

type LoadResult = { kind: "ok"; data: SharedProject } | { kind: "expired" };

async function loadShare(token: string): Promise<LoadResult> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const base = host ? `${proto}://${host}` : "";
  const res = await fetch(`${base}/api/share/${token}`, { cache: "no-store" });
  if (res.status === 410) return { kind: "expired" };
  if (!res.ok) notFound();
  return { kind: "ok", data: (await res.json()) as SharedProject };
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await loadShare(token);

  if (result.kind === "expired") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
        <div className="rounded-2xl border border-neutral-200 bg-white px-8 py-12 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-neutral-800">This link has expired</h1>
          <p className="mt-2 text-sm text-neutral-500">Ask the project owner to share a new link.</p>
        </div>
      </main>
    );
  }

  const { projectTitle, label, allowDownload, renders } = result.data;

  return (
    <main className="min-h-screen bg-neutral-50">
      <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 lg:px-8">
        <header className="mb-8 border-b border-neutral-200 pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Shared render set · read-only</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900">{label || projectTitle}</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {label ? `${projectTitle} · ` : ""}{renders.length} render{renders.length !== 1 ? "s" : ""}
          </p>
        </header>

        {renders.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center text-sm text-neutral-500">
            This project has no renders to show yet.
          </p>
        ) : (
          <ShareGallery renders={renders} allowDownload={allowDownload} />
        )}

        <footer className="mt-10 text-center text-xs text-neutral-400">
          Shared from Architect Loop · anyone with this link can view these renders.
        </footer>
      </div>
    </main>
  );
}
