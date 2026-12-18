# QUALITY

> Status: 2026-12-17. Engineering quality backlog, not a bug tracker.
> Source: `career/12-hardening-plan.md`.

## Current baseline

- 155+ tests in 23 files pass; `svelte-check` 0 errors/0 warnings.
- CI exists: test, typecheck, build.
- Private repo; the architecture work is merged into `master`.
- Root `README.md` added (2026-12-17). Licence ("all rights reserved") and repo
  visibility (private) now agree.
- Static offline app; no server/database observability or backup needed beyond
  the repository.

## P0 — do first

- [x] **Commit and push the architecture branch.** Done 2026-12-03 (`e272bc5`).
- [x] **Merge it.** Done 2026-12-03: CI green, `master` fast-forwarded to the
  branch.

- [x] **Add the missing root `README.md`.** Done 2026-12-17.
  - What it is, who it is for, how to run/test, what is/isn't modeled,
    architecture overview, licence status.

- [x] **Resolve the licence.** Resolved 2026-12-17: repository is private,
  agreeing with the "all rights reserved" notice.

## P1 — next

- [ ] Run the full E2E/browser checks and record results; CI currently covers
  engine/model/document/storage, not UI.
- [ ] Add automated accessibility checks for the canvas/controls; keep the
  manual 390/1024 screenshots.
- [ ] Decide whether to deploy a preview (Vercel/Netlify static); keep Spanish-first.
- [x] Add a short “what is modeled / what is not” section to the README. Done 2026-12-17.

## P2 — later

- [ ] General network solving, transients and field calibration are out of
  scope unless a user need appears.
- [ ] Add component tests for the highest-risk UI (pump controls, wye, nozzle).

## Constraints

- Do not claim certified/operational pump software, field validation or user
  adoption.
- Do not add observability infrastructure; this is a static app.
- Keep the model limits and source registry visible.

## Verification log

| Date | Change | Verification | Remaining risk |
|---|---|---|---|
| 2026-11-30 | Backlog written | — | Not executed yet |
| 2026-12-03 | Branch committed and pushed; baseline updated | 155 tests, typecheck, build pass | README and licence open |
| 2026-12-17 | Track 0: README added, private repo/licence aligned, UX-AUDIT fixes, typed `ApparatusParseError` | 160 tests, typecheck, build, 390/1024 browser checks pass | CI browser/a11y checks open |
