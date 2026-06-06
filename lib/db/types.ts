import type { InputType, Resolution } from "@/lib/engine/types";

export type VersionStatus = "generating" | "ready" | "approved" | "failed";

export interface Project {
  id: string;
  user_id: string;
  title: string;
  input_kind: InputType;
  source_image_url: string;
  created_at: string;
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
  // Board mode fields
  batch_id: string | null;
  generator_label: string | null;
  source: "revise" | "board";
  signedUrl?: string; // attached at read time
}
