"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { InputType } from "@/lib/engine/types";

const RENDERS_BUCKET = "renders";

interface ProjectRow {
  id: string;
  title: string;
  input_kind: InputType;
  created_at: string;
  render_versions: [{ count: number }] | [];
  /** Present when API attaches a signed v0 preview */
  thumbnailUrl?: string;
}

async function fetchProjects(): Promise<ProjectRow[]> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("failed to load projects");
  const data = (await res.json()) as { projects: ProjectRow[] };
  return data.projects;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function ProjectThumbnail({ project }: { project: ProjectRow }) {
  if (project.thumbnailUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={project.thumbnailUrl}
        alt=""
        className="aspect-[4/3] w-full object-cover"
      />
    );
  }
  const initial = project.title.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="flex aspect-[4/3] w-full items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 text-2xl font-semibold text-neutral-400">
      {initial}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: projects, isLoading, error } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const [showForm, setShowForm] = useState(false);

  return (
    <main className="mx-auto max-w-5xl animate-fade-scale-in p-4 sm:p-6">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-neutral-500">Your revision loops and renders</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="min-h-[44px] shrink-0 rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-neutral-800 active:scale-[0.98]"
        >
          New project
        </button>
      </div>

      {showForm && (
        <NewProjectForm
          onCancel={() => setShowForm(false)}
          onCreated={(id) => {
            queryClient.invalidateQueries({ queryKey: ["projects"] });
            router.push(`/projects/${id}`);
          }}
        />
      )}

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load projects. Refresh the page to try again.
        </p>
      )}

      {projects && projects.length === 0 && !showForm && (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">
            ⌂
          </div>
          <h2 className="text-lg font-medium text-neutral-800">No projects yet</h2>
          <p className="mt-2 max-w-sm text-sm text-neutral-500">
            Upload a source image and start your first architect revision loop.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-6 min-h-[44px] rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white active:scale-[0.98]"
          >
            Create your first project
          </button>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projects?.map((p) => {
          const count = p.render_versions[0]?.count ?? 0;
          const updated = formatDate(p.created_at);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => router.push(`/projects/${p.id}`)}
                className="group flex w-full flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-md active:scale-[0.99]"
              >
                <ProjectThumbnail project={p} />
                <div className="flex flex-col gap-2 p-4">
                  <p className="font-medium text-neutral-900 group-hover:text-neutral-950">{p.title}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                    <span>Updated {updated}</span>
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">
                      {count} version{count !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <span className="text-[11px] capitalize text-neutral-400">
                    {p.input_kind.replace(/_/g, " ")}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function uploadErrorMessage(err: unknown, step: string, hadFile: boolean): string {
  const raw = err instanceof Error ? err.message : "";
  if (step === "sign" || raw.includes("upload URL")) {
    return "We couldn't prepare the upload. Try again in a moment.";
  }
  if (raw.includes("storage") || raw.includes("Upload")) {
    return "The image didn't upload fully. Check your connection and pick the file again.";
  }
  if (raw.includes("enum") || raw.includes("not-null") || raw.includes("violates")) {
    return "Database schema is out of date — a migration needs to be applied. Contact support.";
  }
  if (raw.includes("create project") || raw.includes("Failed to create") || step === "create") {
    return hadFile
      ? "Upload worked, but the project couldn't be created. Try once more."
      : "The project couldn't be created. Try once more.";
  }
  return "Something went wrong — give it another try.";
}

function NewProjectForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [inputKind, setInputKind] = useState<InputType>("photoreal_edit");
  const [step, setStep] = useState<"form" | "uploading" | "creating">("form");
  const [formError, setFormError] = useState<string | null>(null);
  const [failedStep, setFailedStep] = useState<"sign" | "upload" | "create">("sign");

  async function handleSubmit() {
    const file = fileRef.current?.files?.[0];
    const needsImage = inputKind !== "text_to_image";
    if (!title.trim() || (needsImage && !file)) {
      setFormError(needsImage ? "Add a title and choose a source image to continue." : "Add a title to continue.");
      return;
    }
    setFormError(null);

    try {
      let sourcePath: string | undefined;

      if (file) {
        setStep("uploading");
        setFailedStep("sign");

        const signRes = await fetch("/api/uploads/sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name }),
        });
        if (!signRes.ok) throw new Error("Failed to get upload URL");
        const { path, token } = (await signRes.json()) as { path: string; token: string };

        setFailedStep("upload");
        const supabase = createClient();
        const { error: uploadErr } = await supabase.storage
          .from(RENDERS_BUCKET)
          .uploadToSignedUrl(path, token, file, { contentType: file.type });
        if (uploadErr) throw new Error(uploadErr.message);
        sourcePath = path;
      }

      setStep("creating");
      setFailedStep("create");
      const createRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), inputKind, sourcePath }),
      });
      if (!createRes.ok) {
        const body = await createRes.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "Failed to create project");
      }
      const { project } = (await createRes.json()) as { project: { id: string } };

      onCreated(project.id);
    } catch (e) {
      setFormError(uploadErrorMessage(e, failedStep, !!file));
      setStep("form");
    }
  }

  const busy = step !== "form";

  return (
    <div className="mb-8 animate-fade-scale-in rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold">New project</h2>
      <div className="flex flex-col gap-3">
        <input
          type="text"
          placeholder="Project title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2 text-sm disabled:bg-neutral-50 disabled:opacity-50"
        />
        <select
          value={inputKind}
          onChange={(e) => setInputKind(e.target.value as InputType)}
          disabled={busy}
          className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2 text-sm disabled:bg-neutral-50 disabled:opacity-50"
        >
          <option value="photoreal_edit">Photoreal edit</option>
          <option value="lineart_render">Lineart render</option>
          <option value="text_to_image">Text to image</option>
        </select>
        {inputKind !== "text_to_image" && (
          <label className="flex min-h-[44px] cursor-pointer flex-col justify-center gap-1">
            <span className="text-xs font-medium text-neutral-500">Source image</span>
            <input ref={fileRef} type="file" accept="image/*" disabled={busy} className="text-sm" />
          </label>
        )}
        {formError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy}
            className="min-h-[44px] rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 active:scale-[0.98] disabled:active:scale-100"
          >
            {step === "uploading" ? "Uploading…" : step === "creating" ? "Creating…" : "Create"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] rounded-lg border border-neutral-300 px-4 py-2 text-sm disabled:opacity-40 active:scale-[0.98]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
