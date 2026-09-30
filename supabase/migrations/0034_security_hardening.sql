-- 0034: fixes from the database security advisor.
--
-- 1. consume_rate_limit / prune_rate_limits (0014) are SECURITY DEFINER and were callable by anon
--    and signed-in browsers through /rest/v1/rpc. Buckets are "<user-or-ip>:<route>", so anyone
--    could exhaust another user's limits, or prune the table to reset their own. The app only
--    calls them with the service role (lib/ratelimit.ts).
-- 2. Pin search_path on the functions that lacked it.
-- 3. Drop profiles_operator_defaults (0024): 0026 replaced its trigger with profiles_guard.
--
-- is_project_owner / is_project_member / can_edit_project stay callable: RLS policies run them as
-- the querying role, and they only answer questions about auth.uid() itself.
-- Idempotent.

REVOKE EXECUTE ON FUNCTION consume_rate_limit(text, int, bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION prune_rate_limits(bigint)             FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION consume_rate_limit(text, int, bigint) TO service_role;
GRANT  EXECUTE ON FUNCTION prune_rate_limits(bigint)             TO service_role;

ALTER FUNCTION profiles_guard()  SET search_path = public;
ALTER FUNCTION spend_day_start() SET search_path = public;

DROP FUNCTION IF EXISTS profiles_operator_defaults();
