-- 0032: contact form inbox.
--
-- Messages sent from /contact (sales, support, partnerships, press, privacy and security
-- requests). Written only by the server route with the service role and read only by the Hub —
-- RLS on with no policies, and no browser grants, so neither anon nor signed-in users can list,
-- read or alter the inbox. The sender's IP is never stored: `ip_hash` is a salted SHA-256 used
-- only to spot repeat abuse.

CREATE TABLE IF NOT EXISTS contact_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email       text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  company     text CHECK (company IS NULL OR char_length(company) <= 160),
  topic       text NOT NULL CHECK (topic IN ('sales', 'support', 'partnership', 'press', 'privacy', 'security', 'other')),
  message     text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 5000),
  -- Set when the sender was signed in, so support can find their account.
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'open', 'replied', 'closed', 'spam')),
  handled_by  text,
  handled_at  timestamptz,
  note        text CHECK (note IS NULL OR char_length(note) <= 2000),
  ip_hash     text,
  user_agent  text CHECK (user_agent IS NULL OR char_length(user_agent) <= 400)
);

CREATE INDEX IF NOT EXISTS contact_messages_created_idx ON contact_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS contact_messages_status_idx  ON contact_messages (status, created_at DESC);
CREATE INDEX IF NOT EXISTS contact_messages_iphash_idx  ON contact_messages (ip_hash, created_at DESC);

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON contact_messages FROM anon, authenticated;
