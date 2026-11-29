# MAIN-PUSH-1

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46232568764

- **Status:** DONE (branch packet/MAIN-PUSH-1, based on packet/CI-11; not merged, no PR). CI: not dispatched from this lane.
- **Tip:** `d9c0bfa2` (code); this record follows it.
- **Changed:** `.github/scripts/main-push-reuse.mjs` (new), `ci.yml` select job (new `reuse` step, `actions: read`), `.github/workflows/main-evidence.yml` (new), `test/architecture/main-push.test.ts` (new; inventory line in repository-hygiene).
- **(a) Skip rule:** on a push to main whose plan tier is full, reuse only if a ci.yml run exists with event workflow_dispatch, completed, conclusion success, head_sha == github.sha and run title exactly `CI full · <sha>` (title binds tier and tested commit). Else run normally; API failure also runs normally.
- **Effect when reused:** select outputs tier=quick, files=[], so postgres, browser, performance, observability and composed jobs are skipped. Quality, architecture, security scans and the reachability roll-up still run; the summary names the reused run. CodeQL is not in ci.yml and is untouched.
- **Docs-only record child:** already quick through `selectMainPush`/`docsOnly`; the reuse step never fires for it (tier is not full).
- **(b)** `main-evidence.yml` on push to main: selects manifests added or changed in before..sha (falls back to first parent if before is unusable) with expected-red-on-demand.mjs, runs each control as evidence.yml does, fails the run if any does not reproduce.
- **Proof:** unit test of `decideReuse` (exact SHA + success + full + dispatch reuses; mismatch, failure, cancelled, in-progress, quick title, wrong event, quick plan all run); workflow pins pass. (b) selection dry run locally on this branch selected one changed control; the push trigger itself cannot be dry-run off main.
- **Preflight:** all green except lock-observability, which also fails on the CI-11 base (sandbox).
- **Review focus:** that quick-with-empty-files is acceptable for a reused main push (quality still runs, about 13 min); `display_title` equality; the Actions API read with the default token.
