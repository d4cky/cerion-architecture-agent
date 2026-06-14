# 02 · Full QA Test Matrix — Architect Loop
*Aligned to OVERVIEW.md. P0 = blocks demo · P1 = important · P2 = polish. `→` action, `=>` expected.*

> Prereq for P0: migrations **0001–0009** applied (verify 0006–0008 in prod), private `renders` bucket, env keys set, fal balance > 0.

---

## A · Auth & Access
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| A1 | Magic-link persists | → email → click link | => /dashboard, survives refresh | P0 |
| A2 | Callback cookies | → open link | => /auth/callback sets session, no `?error=` | P0 |
| A3 | Route guard | logged out → /dashboard | => redirect /login | P0 |
| A4 | API 401 | unauthed → /api/versions, /api/qc, /api/fal | => 401 | P0 |
| A5 | Middleware refresh | → navigate after idle | => session refreshed, no flicker logout | P1 |
| A6 | Stale link | → click expired link | => /login?error=…, not blank | P1 |

## B · Dashboard & Project Creation (incl. trash)
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| B1 | Empty state | new user → /dashboard | => empty state + New Project | P1 |
| B2 | Create photoreal_edit | upload render → title → create | => canvas, base = v0 | P0 |
| B3 | Create lineart_render | upload sketch → create | => project, mode stored | P0 |
| B4 | Create text_to_image (no source) | text_to_image → no upload → create | => allowed, source_image_url null | P0 |
| B5 | Upload validation | non-image / oversized | => rejected, clear msg | P1 |
| B6 | Thumbnail grid | ≥1 project | => cards w/ signed thumb or placeholder, count, date | P1 |
| B7 | Soft-delete | → delete project | => moves to Trash tab, not gone | P1 |
| B8 | Restore from trash | trash tab → restore | => back in active | P1 |
| B9 | Permanent purge | trash → purge | => removed for good | P2 |

## C · Storage & Signed URLs
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| C1 | Signed upload | create project | => PUT to signed URL OK | P0 |
| C2 | fal URL never stored | after gen → check image_url | => Storage path, never fal.media URL | P0 |
| C3 | Signed download valid | open old node (>1h) | => loads (re-signed) | P0 |
| C4 | Private bucket | open object URL unsigned | => denied | P1 |

## D · Revise mode
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| D1 | Cost mode single | prompt → Generate | => 1 cheapest model (Seedream), ~$0.03 est | P0 |
| D2 | Progressive paint | Generate | => image via onCandidate before QC | P0 |
| D3 | QC score | Generate | => 5-dim score pill | P0 |
| D4 | Child of current | from v3 → Generate | => parent_id = v3 | P0 |
| D5 | Latency mode | mode=latency | => first 2 eligible parallel | P1 |
| D6 | Quality mode | mode=quality | => all eligible run | P1 |
| D7 | Auto-retry refine | force fail | => 1 retry, QC reasons appended | P1 |
| D8 | Soft draft on QC outage | break Gemini key | => image kept, unscored, loop OK | P0 |

## E · Text-to-image two-phase (the special flow)
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| E1 | Phase-1 models | T2I project, no source → Generate | => Ideogram v2 + Nano (text) eligible; Seedream excluded | P0 |
| E2 | Auto source swap | after first image | => image becomes source, studio swaps to edit models silently | P0 |
| E3 | Phase-2 edit | type next instruction | => Nano edit + Seedream now eligible | P0 |
| E4 | Ideogram style | inspect request | => style currently hardcoded "realistic" (known gap) | P2 |

## F · Board / Generate All
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| F1 | Multi-card | add 3 cards | => each own prompt/model/ratio | P0 |
| F2 | Concurrency batch | Generate All | => concurrency-limited, others queue | P0 |
| F3 | Budget preflight | near daily cap | => whole batch refused before any call, overage shown | P0 |
| F4 | Batch cluster | after run | => shared batch_id, clustered in timeline | P0 |
| F5 | Anchor no-drift | anchor = v2 | => every card parent = v2 | P0 |
| F6 | Partial failure | one card errors | => that card retryable, others complete | P1 |

## G · Compare mode
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| G1 | Fan-out eligible | Compare ON → Generate | => all eligible models run same instruction | P0 |
| G2 | Both saved + labeled | after run | => saved w/ model labels, shared batch_id | P0 |
| G3 | Winner flagged | after QC | => higher QC → is_winner=true + ✓ | P0 |

## H · Render Final
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| H1 | 4K same model+framing | Render Final | => same model, aspect_ratio/seedream_size reproduced, source=final | P0 |
| H2 | Child of draft | Render Final on v4 | => parent_id = v4 (not sibling) | P0 |
| H3 | Seedream size upgrade | auto_2K draft | => upgraded to auto_4K | P1 |
| H4 | canRenderFinal guards | base/no-prompt/already-final | => disabled appropriately | P1 |
| H5 | Blocked on draft tier | MAX_RESOLUTION=draft | => resolution-gate 403 surfaced, no crash | P0 |

## I · QC scoring
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| I1 | Edit 5-dim | source present | => adherence/consistency/realism/artifact_free/format | P0 |
| I2 | T2I consistency=1 | no source | => consistency fixed 1.0 | P1 |
| I3 | Veto wrong building | geometry changed | => capped 0.5 | P0 |
| I4 | Veto ignored instruction | output ignores prompt | => capped 0.5 | P1 |
| I5 | Pass ≥0.75 | high score | => auto-advance | P0 |
| I6 | Soft banner | 0.5–0.75 | => yellow banner, image kept | P0 |

## J · Proxy guards (server-enforced)
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| J1 | Auth gate | unauthed → /api/fal | => 401 | P0 |
| J2 | Rate limit | >cap non-GET/min | => 429 | P1 |
| J3 | Allowlist | forward to non-fal URL | => 403 | P1 |
| J4 | Daily spend cap | today ≥ cap → Generate | => 402, no fal call | P0 |
| J5 | Resolution gate | request 4K on draft tier | => 403 (gate is active) | P0 |
| J6 | Cost recorded | after run → cost_usd | => actual spend stored | P0 |
| J7 | /api/spend total | several runs | => today's UTC sum + cap | P1 |

## K · Version tree & titles
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| K1 | Tree from parent_id | open timeline | => correct hierarchy | P0 |
| K2 | Branch from old node | select >1h node → Generate | => works, new child | P0 |
| K3 | Source color coding | mixed sources | => revise/board/compare/final styled | P2 |
| K4 | Navigate by node | click node | => viewport loads it | P1 |
| K5 | AI title (background) | open generated version | => title appears once ready, no flicker | P2 |
| K6 | Title no-prompt | open base v0 | => no title, no error | P2 |

## L · Client cache
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| L1 | Identical request dedupe | same parent+instruction+resolution | => reuses existing version, no fal call/cost | P1 |

## M · Security / RLS
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| M1 | Cross-user read | A requests B's data (even guessed UUID) | => RLS denies | P0 |
| M2 | Cross-user write | A inserts into B's project | => denied | P0 |
| M3 | No FAL_KEY in client | grep bundle | => absent | P0 |
| M4 | No service-role/GEMINI in client | grep bundle | => absent | P0 |

## N · Error states (UI)
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| N1 | Balance exhausted | fal 403/exhausted | => clear "credits exhausted" msg | P0 |
| N2 | Model timeout | slow model | => timeout banner, retryable | P1 |
| N3 | All models failed | every adapter errors | => clear alert, failures surfaced | P1 |
| N4 | Daily cap UI | cap hit | => cap banner | P0 |

## O · UI / Responsive
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| O1 | Viewport zoom/pan | scroll/pinch/drag | => works | P1 |
| O2 | Mobile stack | <lg | => columns stack, timeline horiz scroll | P1 |
| O3 | Download | a version | => downloads | P1 |

## P · Adapters & selection (mirror the unit tests)
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| P1 | Nano text vs edit | T2I no source vs source | => text endpoint then /edit after swap | P0 |
| P2 | Ideogram T2I only | non-T2I project | => Ideogram not eligible | P1 |
| P3 | Seedream excluded T2I-no-source | T2I phase 1 | => Seedream excluded | P0 |
| P4 | Aspect/size param | pick 16:9 / preset | => correct per-model param | P1 |

## Q · Migration regression gate
| ID | Title | Steps | Expected | Pri |
|---|---|---|---|---|
| Q1 | 0001–0009 applied | run B4,E2,F4,G2,H1,K5,B7 | => all work | P0 |
| Q2 | Pre-migration fail mode | 0006–0008 missing | => graceful, not silent corruption | P1 |

---

### Smoke set (<10 min before any demo)
**A1, B2, C1, D1, D3, D4, E2, I5, I6, J4, J5, K1, M1, N1** — all P0. If these pass, the live demo holds.
