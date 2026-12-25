# DOCTRINE-TRIM-1 — the instructions say what is done now, once

Status: BUILT (docs only)
CI tier: pending full

## Claims
1. `AGENTS.md`, `CLAUDE.md` and six skills hold only rules in force. The Critical pathspec block is byte-identical.
2. No instruction tells an agent to push `main`, merge locally or use the merge train. The ruleset requires a pull request, and nothing has landed another way since 2026-11-29.
3. No instruction names a model. The old text named four that are no longer used.
4. `ux-grammar` keeps its JSON pin, its guidance anchors and its rules. It now agrees with ADR-0036 on client behaviours.

## Decisions
- **Changed rule:** Critical work, and changes to money, bookings, permissions, signing or `.github/`, are reviewed before they merge. This replaces "nothing waits for a review" (2026-11-15) and writes down the owner's rulings of 2026-12-08 and 2026-12-18 and current practice.
- **Written down for the first time:** the owner merges or says to queue; tax, access, credentials, security settings and software installs wait for the owner (2026-12-22).
- **Removed:** the three skill `ARCHIVE.md` files, `orchestrator-handoff.md`, two August session handoffs and `evidence-packet-template.md`. All are in git at `817c849c7`.
- **`lanes.md`** is a stub that keeps the one CI rule a test cites. Its deploy rule moved to `AGENTS.md` §5.
- **`current-plan.md`** sections dated August to November moved verbatim to the archive.
- **`doctrine-coverage.md`** is marked unmaintained since 2026-07-28 rather than deleted, because ADRs cite it.
- ADRs, packet records, evidence, `learnings.md` and all code, tests and CI are untouched.

## Gates
Run locally on this tree, all green: the ux-grammar pin, surface-runtime seam, surface-grammar conformance, observability, CI tiers, main-push, record-claim fidelity, remerge-packet and AI-coverage tests, and `check-records.sh`'s two checks (no finding names this packet). It merges with `packet/BATCH-253` without conflict. Full CI has not run.

## Test it yourself
Read `AGENTS.md`. It takes about five minutes and should contain nothing you have since overruled.

## Filed
- `review-log.md` has no row for 85 commits on `main`, so the local `post-merge` hook warns on every pull. Catch up or retire the rule.
- Code comments cite `AGENTS.md` sections by numbers that were already out of date before this packet.
