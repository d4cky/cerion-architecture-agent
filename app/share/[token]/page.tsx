import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { SharedProject } from "@/app/api/share/[token]/route";

export const dynamic = "force-dynamic";

async function loadShare(token: string): Promise<SharedProject> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const base = host ? `${proto}://${host}` : "";
  const res = await fetch(`${base}/api/share/${token}`, { cache: "no-store" });
  if (!res.ok) notFound();
  return (await res.json()) as SharedProject;
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { projectTitle, renders } = await loadShare(token);

  return (
    <main className="min-h-screen bg-neutral-50">
      <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 lg:px-8">
        <header className="mb-8 border-b border-neutral-200 pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Shared render set · read-only</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900">{projectTitle}</h1>
          <p className="mt-1 text-sm text-neutral-500">{renders.length} render{renders.length !== 1 ? "s" : ""}</p>
        </header>

        {renders.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center text-sm text-neutral-500">
            This project has no renders to show yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {renders.map((r) => (
              <figure key={r.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.signedUrl} alt={r.title ?? projectTitle} className="w-full object-cover" />
                <figcaption className="flex items-center justify-between p-4 text-sm">
                  <span className="font-medium text-neutral-800">{r.title ?? "Render"}</span>
                  {r.qcScore != null && (
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-500">
                      QC {Math.round(r.qcScore * 100)}%
                    </span>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-neutral-400">
          Shared from Architect Loop · anyone with this link can view these renders.
        </footer>
      </div>
    </main>
  );
}
