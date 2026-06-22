-- New workflow mode: "Render a massing model". A massing model / 3D viewport capture is a
-- distinct input from a finished render (refine) or a line drawing (sketch) — it routes to the
-- depth-conditioned structural renderer so volumes and camera are preserved while materials and
-- lighting are generated. Same additive pattern as 0008 (text_to_image).
ALTER TYPE input_type ADD VALUE IF NOT EXISTS 'massing_render';
