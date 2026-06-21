-- User-configurable daily spend cap. NULL = fall back to the system default
-- (DAILY_SPEND_CAP_USD env). Lets a user set their own ceiling (incl. 0 to pause spending)
-- from Account → Usage.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS daily_spend_cap_usd numeric(8,2);
