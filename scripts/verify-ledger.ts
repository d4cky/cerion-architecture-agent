/**
 * Runtime verification of migration 0027 (spend_ledger) against the live Supabase project,
 * using only the keys already in .env. Proves the security properties that stop FAL_KEY drain:
 *   T1  service role CAN read the ledger        → table exists (migration applied)
 *   T2  anon key CANNOT read the ledger         → users can't see spend data
 *   T3  anon key CANNOT insert into the ledger  → users can't inflate/reset their spend
 *   T4  service role insert→read→delete works   → the trusted server path can record spend
 * Read-only except T4, which inserts one probe row and deletes it again (self-cleaning).
 */
import { config } from "dotenv";
config();
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anon || !service) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const svc = createClient(url, service, { auth: { persistSession: false } });
const cli = createClient(url, anon, { auth: { persistSession: false } });

async function main() {
  const out: string[] = [];
  let pass = 0;
  let fail = 0;
  const ok = (m: string) => { out.push(`  ✓ ${m}`); pass++; };
  const bad = (m: string) => { out.push(`  ✗ ${m}`); fail++; };

  // T1 — service role can read the ledger ⇒ the table exists (0027 applied).
  const t1 = await svc.from("spend_ledger").select("id").limit(1);
  if (t1.error) bad(`T1 service read failed: ${t1.error.message} — is migration 0027 applied?`);
  else ok(`T1 spend_ledger exists and is readable by the service role`);

  // T2 — anon key read must return no rows (RLS enabled, no policy for the browser role).
  const t2 = await cli.from("spend_ledger").select("id").limit(1);
  if (t2.error) ok(`T2 anon read blocked (${t2.error.code ?? "error"}) — clients cannot read spend`);
  else if ((t2.data?.length ?? 0) === 0) ok(`T2 anon read returns 0 rows — clients cannot read spend`);
  else bad(`T2 anon read returned ${t2.data!.length} rows — RLS is NOT locking the ledger!`);

  // T3 — anon key insert must be rejected ⇒ a user cannot fabricate/zero their spend.
  const t3 = await cli.from("spend_ledger").insert({ kind: "fal", cost_usd: 999, user_id: null });
  if (t3.error) ok(`T3 anon insert rejected (${t3.error.code ?? "error"}) — clients cannot inflate/reset spend`);
  else bad(`T3 anon insert SUCCEEDED — clients CAN write the ledger! (this must not happen)`);

  // T4 — service role can record + read + clean up a probe row.
  const probeId = randomUUID();
  const ins = await svc
    .from("spend_ledger")
    .insert({ id: probeId, kind: "fal", cost_usd: 0.00001, model: "verify-probe", request_target: "verify" })
    .select("id");
  if (ins.error) {
    bad(`T4 service insert failed: ${ins.error.message}`);
  } else {
    const back = await svc.from("spend_ledger").select("id, cost_usd, kind").eq("id", probeId).maybeSingle();
    const del = await svc.from("spend_ledger").delete().eq("id", probeId);
    if (back.data && !del.error) ok(`T4 service insert→read→delete round-trip works (probe cleaned up)`);
    else bad(`T4 round-trip issue: readBack=${!!back.data} deleteError=${del.error?.message ?? "none"}`);
  }

  console.log("\nspend_ledger (migration 0027) verification:\n" + out.join("\n"));
  console.log(`\n${fail === 0 ? "✅ ALL PASS" : "❌ " + fail + " FAILED"} (${pass} passed, ${fail} failed)\n`);
  process.exit(fail === 0 ? 0 : 2);
}

main().catch((e) => { console.error(e); process.exit(1); });
