-- Profile avatar. Stores the storage PATH (signed for display); NULL = use the initials
-- fallback. Lives in the existing renders bucket under <user_id>/avatar/.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url text;
