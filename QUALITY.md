# QUALITY

> Status: 2026-11-30. Engineering quality backlog, not a bug tracker.
> Source: `career/12-hardening-plan.md`.

## Current baseline

- 148 tests in 23 files pass; `svelte-check` 0 errors/0 warnings.
- CI exists: test, typecheck, build.
- Public repo; `architecture-steps-0-2` is local-only with 47 dirty files.
- No root README. Proprietary “all rights reserved” licence while the repo is
  public — resolve this contradiction.
- Static offline app; no server/database observability or backup needed beyond
  the repository.

## P0 — do first

- [ ] **Commit and push the architecture branch.**
  - The valuable final work (typed intents, facade removals, solver migration)
    exists only in the working tree. Commit in logical chunks, push the branch,
    then open a PR/merge deliberately.
  - Acceptance: `git status` clean; the branch is on `origin`; CI is green.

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
|  |  |  |  |
