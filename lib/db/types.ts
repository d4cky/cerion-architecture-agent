import type { InputType, Resolution } from "@/lib/engine/types";

export type VersionStatus = "generating" | "ready" | "approved" | "failed";

export interface Project {
  id: string;
  user_id: string;
  title: string;
  input_kind: InputType;
  source_image_url: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface RenderVersion {
  id: string;
  project_id: string;
  parent_id: string | null;
  feedback_text: string | null;
  image_url: string | null;
  model_used: string | null;
  qc_score: number | null;
  status: VersionStatus;
  resolution: Resolution;
  cost_usd: number;
  created_at: string;
  // Framing — persisted so Render Final reproduces the original ratio at 4K
  aspect_ratio: string | null;   // Nano: "16:9", "1:1", etc.
  seedream_size: string | null;  // Seedream: "landscape_16_9", "auto_2K", etc.
  // Board mode / compare mode fields
  batch_id: string | null;
  generator_label: string | null;
  source: "revise" | "board" | "compare" | "final";
  is_winner: boolean;
  title: string | null;
  edit_recipe?: unknown | null; // EditRecipe JSON when produced by the in-app editor
  // Version-history attribution (migration 0017) — who created this render.
  created_by?: string | null;
  author_email?: string | null;
  signedUrl?: string; // attached at read time
}
