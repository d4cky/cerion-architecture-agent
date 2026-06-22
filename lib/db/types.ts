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
  signedUrl?: string; // full-res URL, attached at read time — use only for the active viewport
  thumbUrl?: string;  // small thumbnail URL — use in grids/timelines/cards to cut egress
}

// Data flywheel (migration 0020).
export interface TrainingAsset {
  id: string;
  user_id: string;
  org_id: string | null;
  project_id: string | null;
  version_id: string | null;
  input_geometry_url: string | null;
  finalized_prompt: string | null;
  winning_render_url: string | null;
  qc_score: number | null;
  created_at: string;
}

// CAD viewport bridge (migration 0021). Plaintext token + hash are never returned to clients.
export interface ApiToken {
  id: string;
  name: string;
  prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export type FirmLoraStatus = "pending" | "training" | "ready" | "failed";

export interface FirmLora {
  id: string;
  org_id: string | null;
  user_id: string | null;
  project_id: string | null;
  status: FirmLoraStatus;
  lora_url: string | null;
  trigger_word: string | null;
  request_id: string | null;
  asset_count: number;
  error: string | null;
  trained_at: string | null;
  created_at: string;
}
