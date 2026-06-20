-- Distributed (cross-instance) rate limiting. The in-memory limiter only protects a
-- single warm serverless instance, so an attacker can spread requests to bypass it.
-- This fixed-window counter lives in Postgres and is incremented atomically.

CREATE TABLE IF NOT EXISTS api_rate_limits (
  bucket       text   NOT NULL,   -- "<user-or-ip>:<route>"
  window_start bigint NOT NULL,   -- epoch window index (floor(now/window))
  count        int    NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

-- Only the service role touches this table (via the RPC below); enable RLS with no
-- policy so anon/auth roles can never read or write it.
ALTER TABLE api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomically increment the counter for (bucket, window) and report whether the caller
-- is still under the limit. SECURITY DEFINER so it runs with the table owner's rights.
CREATE OR REPLACE FUNCTION consume_rate_limit(p_bucket text, p_limit int, p_window bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  INSERT INTO api_rate_limits (bucket, window_start, count)
  VALUES (p_bucket, p_window, 1)
  ON CONFLICT (bucket, window_start)
  DO UPDATE SET count = api_rate_limits.count + 1
  RETURNING count INTO v_count;
  RETURN v_count <= p_limit;
END;
$$;

-- Helper to prune old windows (call from a cron if desired).
CREATE OR REPLACE FUNCTION prune_rate_limits(p_older_than bigint)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM api_rate_limits WHERE window_start < p_older_than;
$$;
