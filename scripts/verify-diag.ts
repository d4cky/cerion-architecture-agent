import { config } from "dotenv";
config();
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const svc = createClient(url, service, { auth: { persistSession: false } });

async function probe(table: string, cols = "*") {
  const r = await svc.from(table).select(cols).limit(1);
  return r.error ? `NOT REACHABLE (${r.error.code ?? ""} ${r.error.message})` : `reachable`;
}

async function main() {
  console.log("Project URL:", url);
  console.log("profiles       :", await probe("profiles", "id"));           // known (0001)
  console.log("api_rate_limits:", await probe("api_rate_limits", "bucket")); // known RLS-no-policy (0014)
  console.log("spend_ledger   :", await probe("spend_ledger", "id"));        // NEW (0027)
  // Does profiles even expose the columns 0026 depends on?
  const p = await svc.from("profiles").select("tier, approved").limit(1);
  console.log("profiles.tier/approved columns:", p.error ? `missing (${p.error.message})` : "present");
}
main().catch((e) => { console.error(e); process.exit(1); });
