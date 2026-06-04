"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { InputType } from "@/lib/engine/types";

const RENDERS_BUCKET = "renders";

interface ProjectRow {
  id: string;
  title: string;
  input_kind: InputType;
  created_at: string;
  render_versions: [{ count: number }] | [];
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

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: projects, isLoading, error } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const [showForm, setShowForm] = useState(false);

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Projects</h1>
        <button
          onClick={() => setShowForm(true)}
          className="rounded bg-neutral-900 px-4 py-2 text-sm text-white"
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

      {isLoading && <p className="text-sm text-neutral-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">Failed to load projects.</p>}

      {projects && projects.length === 0 && !showForm && (
        <p className="text-sm text-neutral-500">No projects yet. Create one to get started.</p>
      )}

      <ul className="flex flex-col gap-3">
        {projects?.map((p) => {
          const count = p.render_versions[0]?.count ?? 0;
          return (
            <li key={p.id}>
              <button
                onClick={() => router.push(`/projects/${p.id}`)}
                className="w-full rounded-lg border border-neutral-200 p-4 text-left hover:bg-neutral-50"
              >
                <p className="font-medium">{p.title}</p>
                <p className="mt-1 text-xs text-neutral-500">
                  {p.input_kind.replace(/_/g, " ")} · {count} version{count !== 1 ? "s" : ""} · {formatDate(p.created_at)}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function NewProjectForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [inputKind, setInputKind] = useState<InputType>("photoreal_edit");
  const [step, setStep] = useState<"form" | "uploading" | "creating">("form");
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit() {
    const file = fileRef.current?.files?.[0];
    if (!title.trim() || !file) { setFormError("Title and image are required."); return; }
    setFormError(null);

    try {
      setStep("uploading");

      // 1. Get a signed upload URL from the server.
      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name }),
      });
      if (!signRes.ok) throw new Error("Failed to get upload URL");
      const { path, token } = (await signRes.json()) as { path: string; token: string };

      // 2. Upload directly to Supabase Storage via signed URL.
      const supabase = createClient();
      const { error: uploadErr } = await supabase.storage
        .from(RENDERS_BUCKET)
        .uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (uploadErr) throw new Error(uploadErr.message);

      // 3. Create the project + v0.
      setStep("creating");
      const createRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), inputKind, sourcePath: path }),
      });
      if (!createRes.ok) throw new Error("Failed to create project");
      const { project } = (await createRes.json()) as { project: { id: string } };

      onCreated(project.id);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Something went wrong");
      setStep("form");
    }
  }

  const busy = step !== "form";

  return (
    <div className="mb-6 rounded-lg border border-neutral-200 p-4">
      <h2 className="mb-4 text-sm font-semibold">New project</h2>
      <div className="flex flex-col gap-3">
        <input
          type="text"
          placeholder="Project title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          className="rounded border border-neutral-300 px-3 py-2 text-sm disabled:opacity-50"
        />
        <select
          value={inputKind}
          onChange={(e) => setInputKind(e.target.value as InputType)}
          disabled={busy}
          className="rounded border border-neutral-300 px-3 py-2 text-sm disabled:opacity-50"
        >
          <option value="photoreal_edit">Photoreal edit</option>
          <option value="lineart_render">Lineart render</option>
          <option value="text_in_image">Text in image</option>
        </select>
        <label className="flex cursor-pointer flex-col gap-1">
          <span className="text-xs text-neutral-500">Source image</span>
          <input ref={fileRef} type="file" accept="image/*" disabled={busy} className="text-sm" />
        </label>
        {formError && <p className="text-xs text-red-600">{formError}</p>}
        <div className="flex gap-2">
          <button
            onClick={handleSubmit}
            disabled={busy}
            className="rounded bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-40"
          >
            {step === "uploading" ? "Uploading…" : step === "creating" ? "Creating…" : "Create"}
          </button>
          <button
            onClick={onCancel}
            disabled={busy}
            className="rounded border border-neutral-300 px-4 py-2 text-sm disabled:opacity-40"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
