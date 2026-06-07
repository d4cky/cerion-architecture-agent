/** Shared Gemini auth/env resolution — used by /api/qc and version title generation. */

import type { GoogleGenAIOptions } from "@google/genai";

export function cleanEnvValue(value?: string) {
  if (!value) return undefined;
  return value.replace(/\s+#.*$/, "").replace(/\\+$/, "").trim();
}

export type GeminiAuth =
  | { mode: "apiKey"; apiKey: string }
  | { mode: "enterprise"; project: string; location: string; accessToken?: string }
  | { mode: "unavailable" };

export function resolveGeminiAuth(): GeminiAuth {
  const devApiKey = cleanEnvValue(process.env.GOOGLE_API_KEY);
  const geminiApiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const apiKey = devApiKey ?? geminiApiKey;
  const accessToken = cleanEnvValue(
    process.env.GEMINI_ACCESS_TOKEN ?? process.env.GOOGLE_GENAI_ACCESS_TOKEN,
  );
  const enterpriseFlag = cleanEnvValue(
    process.env.GEMINI_USE_ENTERPRISE ?? process.env.GOOGLE_GENAI_USE_ENTERPRISE,
  )?.toLowerCase();
  const useEnterprise = enterpriseFlag
    ? ["1", "true", "yes"].includes(enterpriseFlag)
    : Boolean(accessToken);
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION;

  if (useEnterprise && project && location) {
    return { mode: "enterprise", project, location, accessToken };
  }
  if (apiKey) return { mode: "apiKey", apiKey };
  return { mode: "unavailable" };
}

export function geminiClientOptions(auth: GeminiAuth): GoogleGenAIOptions | null {
  if (auth.mode === "apiKey") return { apiKey: auth.apiKey };
  if (auth.mode === "enterprise") {
    return auth.accessToken
      ? {
          enterprise: true,
          project: auth.project,
          location: auth.location,
          googleAuthOptions: { credentials: { access_token: auth.accessToken } } as never,
        }
      : { enterprise: true, project: auth.project, location: auth.location };
  }
  return null;
}

/** Same model as /api/qc — keeps title generation working when QC works. */
export const GEMINI_TEXT_MODEL = "gemini-3.1-flash-lite";
