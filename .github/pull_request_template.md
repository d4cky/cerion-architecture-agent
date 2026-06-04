## Phase / scope
<!-- e.g. Phase 6 — approve + final re-gen -->

## Acceptance (from SPEC.md)
- [ ] Acceptance check for this phase passes locally
- [ ] `npm test` green
- [ ] `npx tsc --noEmit` clean
- [ ] No `FAL_KEY` / service-role key on the client
- [ ] RLS unaffected; ownership re-checked in any new mutating route
- [ ] All touched `// VERIFY:` comments resolved or still flagged intentionally

## Notes
<!-- decisions, trade-offs, follow-ups -->
