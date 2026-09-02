# Golden set

Fixed architectural cases every candidate model is measured against. This is what makes the
eval harness worth having: public benchmarks tell you which model makes nicer pictures, and
none of them tell you which model keeps a building's geometry intact.

## Why this can't be generic

The cases must be **real work from the workflows we serve** — actual sketches, actual massing
viewports, actual renders needing a material change. A model that scores well on stock prompts
can still warp a facade. Specificity is also what makes the resulting scorecards something no
competitor can reproduce.

## Creating the set

1. `cp manifest.example.json manifest.json`
2. Replace every `example.com` URL with a real, publicly-fetchable image URL (fal and the
   Gemini grader both fetch them server-side, so a signed URL must outlive the run).
3. Adjust instructions to match the images.

**Licensing:** these are client-derived drawings in most cases. Confirm you have the right to
use and store them before committing anything here, and prefer a private bucket over the repo
for anything sensitive — the manifest holds URLs, not images, precisely so it can.

## Rules the manifest must satisfy

- Unique `id` per case — the scorecard keys on it, so renaming one breaks comparability
- `sourceImageUrl` required for `photoreal_edit`, `lineart_render`, `massing_render`
- `text_to_image` cases have no source
- `maskImageUrl` only for surgical-fill cases
- At least **5 cases per workflow**, or a win there is an anecdote rather than a measurement

`mustPreserve` is a human reference for reviewing outputs. It is not scored.

## Running

```bash
npm run eval -- --model <fal model id> --dry-run   # prove the pipeline, spend nothing
npm run eval -- --model <fal model id>             # real run, needs FAL_KEY + GOOGLE_API_KEY
npm run eval -- --model <id> --baseline evals/baseline-<id>.json
```

Scorecards are written to `evals/` as JSON (for diffing and as a baseline) and Markdown (for
reading). Keep the baseline for each stable model committed — it is what a future candidate
gets compared against, and what catches a provider silently changing a model behind its alias.
