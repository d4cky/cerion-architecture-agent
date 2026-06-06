-- Persist the aspect ratio / size preset chosen for each version so Render Final
-- can reproduce the correct framing at 4K without asking the user to re-select.
alter table render_versions
  add column aspect_ratio  text,   -- Nano: "16:9", "1:1", etc.
  add column seedream_size text;   -- Seedream: "landscape_16_9", "auto_2K", etc.
