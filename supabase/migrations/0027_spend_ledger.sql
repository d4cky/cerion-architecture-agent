-- Server-authoritative spend ledger.
--
-- Before this, the daily spend cap was summed from render_versions.cost_usd + ai_call events —
-- BOTH browser-writable (RLS FOR ALL). A user could delete/zero their rows to reset the sum, and
-- the fal proxy never recorded the cost of a SUCCESSFUL generation (cost was only written when the
-- client voluntarily called /api/versions). Either way a scripted client could drain the FAL_KEY.
--
-- The ledger is written ONLY at trusted server chokepoints — the fal proxy (on each successful
-- model submit) and logAiCall (each Gemini call) — using the service role. RLS is enabled with NO
-- policy, so the anon/authenticated browser roles can neither read nor write it. The cap is now
-- computed from this table alone (see lib/spend.ts sumLedgerTodayUsd), so tampering with the
-- display tables (render_versions/events) can no longer lift the ceiling.

CREATE TABLE IF NOT EXISTS spend_ledger (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  kind           text NOT NULL,               -- 'fal' (image gen) | 'ai' (Gemini text/vision)
  cost_usd       numeric(10,5) NOT NULL DEFAULT 0,
  model          text,                         -- model id / target, for audit
  request_target text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Cap queries filter by (user_id, created_at >= today) and (created_at >= today) for the global sum.
CREATE INDEX IF NOT EXISTS spend_ledger_user_created_idx ON spend_ledger(user_id, created_at);
CREATE INDEX IF NOT EXISTS spend_ledger_created_idx      ON spend_ledger(created_at);

-- RLS on, no policy → only the service role can touch it. The browser can never read or reset it.
ALTER TABLE spend_ledger ENABLE ROW LEVEL SECURITY;
