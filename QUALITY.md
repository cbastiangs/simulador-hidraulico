# QUALITY

> Status: 2026-12-03. Engineering quality backlog, not a bug tracker.
> Source: `career/12-hardening-plan.md`.

## Current baseline

- 155 tests in 23 files pass; `svelte-check` 0 errors/0 warnings.
- CI exists: test, typecheck, build.
- Public repo; `architecture-steps-0-2` is on `origin`, clean, not yet merged
  to `master`.
- No root README. Proprietary “all rights reserved” licence while the repo is
  public — resolve this contradiction.
- Static offline app; no server/database observability or backup needed beyond
  the repository.

## P0 — do first

- [x] **Commit and push the architecture branch.** Done 2026-12-03 (`e272bc5`).
- [ ] **Merge it.** Open a PR to `master`, let CI go green, merge.
  - Acceptance: CI green on the PR; `master` contains `e272bc5`.

- [ ] **Add the missing root `README.md`.**
  - What it is, who it is for, screenshots, how to run/test, model limits,
    licence status.
  - Acceptance: a new reader can run and understand it without reading
    `docs/ARCHITECTURE.md`.

- [ ] **Resolve the licence.**
  - The repo is public but the licence is “all rights reserved.” Either choose
    an open licence compatible with the intent, or make the repo private.
  - Acceptance: the licence and repo visibility agree.

## P1 — next

- [ ] Run the full E2E/browser checks and record results; CI currently covers
  engine/model/document/storage, not UI.
- [ ] Add automated accessibility checks for the canvas/controls; keep the
  manual 390/1024 screenshots.
- [ ] Decide whether to deploy a preview (Vercel/Netlify static) for portfolio
  use; keep Spanish-first.
- [ ] Add a short “what is modeled / what is not” section to the README.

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
| 2026-12-03 | Branch committed and pushed; baseline updated | 155 tests, typecheck, build pass | Branch not merged; README and licence open |
|  |  |  |  |
