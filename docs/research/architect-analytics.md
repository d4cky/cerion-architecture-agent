# Research: Architect analytics & render-pass features — what we can / should build

**Context (the key constraint).** Architect-Loop is an **AI image-generation** product. Renders
come from diffusion models on fal (Nano Banana Pro, Seedream 4.5, Ideogram) — we get a **flat
RGB image** out, nothing else. The features in the brief largely assume a **3D scene + a
physically-based renderer** (Blender/V-Ray/ComfyUI-with-3D), which produce depth, material IDs,
GI passes, and calibrated lighting *because they own the scene data*. We don't have a scene
graph, materials, light units, or camera physics — so each item has to be re-evaluated for an
AI pipeline.

The honest split is: **(1)** pure post-processing of our output image (cheap, real today),
**(2)** *estimated* passes via extra ML models (real but approximate, +cost/latency),
**(3)** things that require a 3D/PBR pipeline we don't have (only "declared", not measured),
**(4)** strategic pivots (node graph / ComfyUI).

> ⚠️ **Legal/honesty caveat that gates a lot of this:** false-color "Lux/Candela" heatmaps,
> solar studies, and albedo checks are sold as *proof of physical compliance*. An AI render is
> **not a calibrated simulation** — its pixels aren't lux, its shadows aren't tied to a solar
> vector. If we present estimates as certified daylight/compliance data we create real liability
> and mislead clients/city boards. Everything below ships as an **"analysis aid,"** never as a
> stamped simulation, unless we add a true PBR backend.

---

## 1. Image statistics & histograms

| Feature | Feasibility | Effort | Notes |
|---|---|---|---|
| **Luminance histogram** | ✅ Now | Low | Pure pixel math on the output image. Real, useful (spot crushed shadows / blown highlights). |
| **RGB channel histograms / split** | ✅ Now | Low | Trivial in-browser. |
| **Relative exposure / false-color heatmap** | ⚠️ Now (relative only) | Low–Med | We can map brightness → color bands ("zones"), like a camera zebra/false-color. **Cannot** claim Lux/Candela — those need a calibrated PBR sim. Label as *relative luminance*, not lux. |
| **Color-temperature read (2700K vs 5000K)** | ⚠️ Approx | Med | Can *estimate* white-balance/temperature from pixels, but it's descriptive, not authoritative. |

**Verdict:** This is the **strongest quick win**. Histograms + RGB split + a relative false-color
overlay are genuine, ship-this-week features that fit our existing output-image flow and need
**no backend** (HTML5 Canvas / WebGL). High value for "does this read like real light?" without
overclaiming.

## 2. Render passes (AOV) — depth, material ID, GI, normals

These are the heart of a node renderer and the hardest fit, because **we never had a 3D scene**.
But several can be *estimated* from the 2D image with dedicated models:

| Pass | Feasibility | How |
|---|---|---|
| **Z-Depth / distance map** | ⚠️ Estimated | Monocular depth model (Depth-Anything / MiDaS) on the output → grayscale depth. Approximate but visually correct. +1 model call. |
| **Material ID / Cryptomatte (click-to-isolate)** | ⚠️ Estimated | Semantic/instance segmentation (SAM, OneFormer) → clickable masks. Enables "select this wall" UX, but masks are guessed, not authored. |
| **Normal map** | ⚠️ Estimated | Normal-estimation model. Lowest value-for-effort of the three. |
| **Direct vs indirect (GI) split** | ❌ Not feasible | A 2D image has no light-transport data; you can't separate bounce light after the fact. Only a real renderer produces this. |

**Verdict:** **Depth** (atmosphere/scale checks) and **segmentation** (click-to-isolate a
wall/window) are the two worth doing — and segmentation unlocks a real workflow: *isolate a
region → regenerate/edit only that area* (inpainting), which is a far better product feature than
a static pass. Each is an extra model (cost, latency, failure modes). GI separation is off the
table without PBR.

## 3. Metadata & simulation specs (sun/sky, EXIF, albedo)

| Item | Feasibility | Notes |
|---|---|---|
| **Declared specs** (intended time/sun, camera lens, materials) | ✅ Now | We already capture intent in the prompt/brief and now in **style "Required elements"**. Store it as structured metadata on the version. |
| **Verified sun/sky vectors & solar study** | ❌ Not without PBR | We can't prove shadows match a solar azimuth/altitude — there's no geo-located sun in a diffusion model. Declared-only. |
| **Camera EXIF (focal length, f-stop, distortion)** | ⚠️ Declared / loose | We can *request* "24mm wide-angle" in the prompt and record it; we can't guarantee the model obeyed it. |
| **Material albedo values** | ❌ Not measurable | No reliable way to read true reflectance off an AI image. |

**Verdict:** Reframe from *measurement* to **provenance**: attach a structured **"render spec"**
(intended sun/time, camera, key materials + dimensions) to each version — exactly what the new
style-spec field starts. It's honest ("here's what we asked for"), useful for client docs, and
needs no simulation. Don't ship anything that implies legal solar/daylight certification.

## 4. Tech-stack notes (React Flow / Litegraph / ComfyUI)

- **Histograms via Canvas/WebGL:** ✅ correct and low-risk — do this.
- **React Flow / Litegraph node canvas:** This implies turning the product into a **node-based
  pipeline**. That's a large UX/architecture pivot away from our current prompt→image flow. Only
  worth it if node-editing is the core direction; otherwise it's a big build for little near-term
  user value.
- **ComfyUI as headless backend:** Strategic fork in the road. ComfyUI gives the *real* node
  graph + (with 3D/Stable Diffusion control) some genuine passes — but it means **owning model
  infra** instead of calling fal, plus GPU ops, cost, and maintenance. It's the only path to
  *authentic* AOV/PBR data, but it's a company-level bet, not a feature.

---

## Recommended sequencing

1. **Now / quick wins (post-process, no backend):** luminance + RGB histograms, relative
   false-color exposure overlay. Add a small "Analyze" panel on a render. *(Real, honest, cheap.)*
2. **Next (one model each):** monocular **depth pass**, then **segmentation → click-to-isolate →
   inpaint a region**. The latter is a product feature, not just a pass.
3. **Provenance, not simulation:** structured **render-spec metadata** per version (sun/time,
   camera, materials/dimensions) — extends the new style "Required elements." Export it with the
   image for client decks.
4. **Strategic, defer:** node-graph UI and/or ComfyUI backend — only if we commit to a
   node-based, infra-owning direction. Don't start here.

**Guardrail throughout:** label estimated/declared data as *aids/intent*, never as certified
daylight, solar, or compliance simulation.
