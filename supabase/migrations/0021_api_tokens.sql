-- CAD viewport bridge: scoped, revocable API tokens so native plugins (SketchUp, Rhino /
-- Grasshopper) can POST a captured viewport to the headless render API without a browser
-- session. Only the SHA-256 hash is stored — the plaintext token is shown to the user exactly
-- once at creation. A short prefix is kept for display ("cer_ab12…").

create table if not exists api_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  name        text not null default 'CAD plugin',
  token_hash  text not null unique,         -- sha256 hex of the plaintext token
  prefix      text not null,                -- first chars, for identification only
  last_used_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists api_tokens_user_idx on api_tokens(user_id);
create index if not exists api_tokens_hash_idx on api_tokens(token_hash);

alter table api_tokens enable row level security;

-- Owners manage their own tokens from the app. The headless API verifies tokens with the
-- service role (bypasses RLS) since the caller has no session — only a bearer token.
create policy api_tokens_own on api_tokens for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
