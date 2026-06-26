import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/site/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read of the feature-flag map so client features can gate themselves, e.g.
//   const { data: flags } = useQuery({ queryKey: ["flags"], queryFn: () => fetch("/api/flags").then(r => r.json()) });
//   if (flags?.four_k_render) { ...show the 4K button... }
// Flags are not secret; only the operator console (service role) can change them.
export async function GET() {
  const flags = await getFeatureFlags();
  return NextResponse.json({ flags });
}
