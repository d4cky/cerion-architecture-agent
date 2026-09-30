# Cerion CAD Bridge (Epic 5)

Native plugins that pull Cerion into the environment where drawings originate. Each captures the
current viewport + its camera and POSTs to the **headless render API**, then opens the returned
photoreal render. Model provider keys never leave the server; the plugin authenticates with a scoped
API token.

These plugins are reference deliverables — they are **not** part of the Next.js build or the JS
test suite.

## How it works

```
CAD viewport ──capture PNG + camera──▶ POST /api/headless/render  (Authorization: Bearer cer_…)
                                            │  token auth · rate limit · plan credits  
                                            │  upload viewport → engine → spatial render → QC → winner
                                            ▼
                                     { versionId, imageUrl, qcScore }  ──▶ open in CAD
```

Server pieces:
- `app/api/headless/render/route.ts` — token-authenticated render (reuses the engine + plan credits).
- `app/api/tokens/route.ts` — mint / list / revoke API tokens (session-authed, from the web app).
- `lib/headless/auth.ts` — token hashing + verification.
- Migration `0021_api_tokens.sql` — `api_tokens` (SHA-256 hashed; plaintext shown once).

## Setup

1. In the Cerion web app: **Account ▸ API tokens ▸ New token**. Copy the `cer_…` value (shown once).
2. Note your **Project ID** (the uuid in the project URL).
3. Install the plugin for your tool (below) and paste the token + project id.

## SketchUp

Copy `sketchup/cerion_bridge.rb` into SketchUp's `Plugins` folder. Then:
`Extensions ▸ Cerion ▸ Set API Token`, `Set Project`, then `Render current view`.

## Rhino / Grasshopper

A Grasshopper component is the planned equivalent: a Python (`GhPython`) node that captures the
active Rhino viewport (`RhinoDoc.ActiveDoc.Views.ActiveView.CaptureToBitmap`), reads the parallel
camera (`viewport.GetCameraFrame`), and POSTs the same payload to `/api/headless/render`. The
request/response contract is identical to the SketchUp script — see `sketchup/cerion_bridge.rb`.

## Request contract

`POST /api/headless/render` with `Authorization: Bearer <token>`:

```jsonc
{
  "projectId": "uuid",
  "instruction": "warm dusk lighting, board-formed concrete",
  "sourceImageB64": "<base64 PNG of the viewport>",  // or "sourceImageUrl" (an image already on the Cerion CDN)
  "inputKind": "photoreal_edit",                      // or "lineart_render"
  "camera": { "perspective": false, "eye": [...], "target": [...], "height": 1200 }
}
```

Response: `{ versionId, imageUrl, qcScore, passedThreshold, credits }` (credits charged for the run). The new version also shows
up in the project's timeline in the web app.
