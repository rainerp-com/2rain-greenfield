# WRITE-FENCE-1 · No business write commits under a release that is no longer live (X12-check B1)

Status: STOPPED (queue merge, 2026-11-30). Branch `packet/WRITE-FENCE-1`, head after this record: see the branch tip. Code unchanged since `50020d3df`; main merged twice (latest `8cd2af985`, #162), migration 0087 renumbered to `0089_business_write_fence.sql` (main's top is 0088), no rung. Snapshots IDENTICAL at the merged head ([snapshots run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46352891040)). All 16 controls killed on the merged head, every WRITE-FENCE-1 control included ([controls run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46352894646)). Files on `b6c598361`: write-fence, write-fence-world, write-fence-swap, release-activation, inventory-terminal-state ([run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46360868582)) and customization-world, inventory-posting, fulfillment, saved-filter, application-grants ([run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46360864440)) all passed. `workflow-consumer` was not rerun after the merge.

STOP: the full CI on `b6c598361` is red ([run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46360872410)). No PR was opened.
1. GATE (needs an orchestrator ruling): `test/performance/page-budget.test.ts`, pin `task: confirm` in `test/performance/page-budgets.ts` (299 statements, 17 repeats). Measured 302 statements and 19 repeats: the fence's definer call in BOTH transaction owners (trust service and `#post`, design A1) on Confirm's write path. The file's own rule makes every raise orchestrator-ruled, and the lane rules forbid editing a gate to pass it, so I did not touch it. Ruling needed: raise the pin to 302/19 with this reason, or fold the two fence calls into one.
2. FIXTURES written under a non-live release (the fence refuses by design, `MODULE_WRITE_RELEASE_MOVED`): `test/postgres/module-runtime.test.ts` fails 8 tests (3, 4, 6, 7, 8, 9, 10, 13; shard 40). Its views are issued for the candidate `releases[1]` while the pointer is on `releases[0]`. `inventory-terminal-state` had the same shape and is fixed (the candidate is made live after prepare). `module-runtime` needs the same re-pointing per test (about 10 sites use `issuedCandidateView`). Not done: CI is the only runner here and each round costs about 30 minutes.
3. `test/postgres/date-maths.test.ts` (X7, shard 36) fails `VERIFICATION_SEARCH_EXCLUSION_FAILED` on `custom_rental_contract_lines_days_charged`. It is green on main, so this is either a merge interaction with #162 or a fence effect; not yet diagnosed.
Also done this round: `date-maths` moved to shard postgres-36 so postgres-38 fits its 480 s budget (`test-reachability` passes).

checklist: pass (code unchanged from the reviewed MERGE; items 1-8 as in the fix-round records below).

## Owed before first tenant
- WF1-check2 N1: a connection drop between the swap and its verification ends UNVERIFIED and clears only through `recover`; the web form's `expected` refuses a never-verified swap, so it needs the CLI `recover`.
- WF1-check2 N2: the early return at `customization-service.ts:2298` reports a superseded patch as activated with its own release id and root without reading its receipt; the CLI prints "Live: release <that root>" although a successor is live (`customize-cli.ts:111`).
- WF1-check2 N3: stale comment at `inventory-posting-service.ts:946` (the stock serializer no longer runs immediately after BEGIN).
- WF1-check2 N4: the G1 control's reproduction is cited only through the round-two record link.
- WF1-check2 N5: posting's `lock_timeout` also bounds the staff-session wait, so a slow same-session request can time out a posting before it reaches stock.
- WF1-check N: passkey decisions lock the policy epoch before the pointer; staff activation can wait on the staff-clock advisory lock under the pointer when the approver has `decisions_after` set (named exceptions in the design note's lock-order section).
- WF1-review N1: tax review reads the generation without locking it, so an R1 review row can commit after R2 activates; confirmation rechecks the fence (`0072_tax_catalog.sql:372`).
- WF1-review N2: geocoding can spend quota and send an address to the provider, and an attachment can reach the scanner, before a later fence refuses completion.
- WF1-review N3: ledger, open-item and booking executors attest approval on a separate connection; a replay with a newly issued confirmation can store a grant although it returns the original receipt.

Status: BUILT. Branch `packet/WRITE-FENCE-1`.
Fix round 3 (WF1-check G3): code tip `50020d3df91cba855631003afd383c1271a0712c`. A retry may activate if the attempt has no swap receipt. A swap without successful verification returns `CUSTOMIZE_ACTIVATION_UNVERIFIED`. A verified swap returns `activated` with its exact release ID and root. Unreadable evidence returns `CUSTOMIZE_ACTIVATION_UNCONFIRMED` after backoff.
Five PostgreSQL suites passed, including acknowledgment loss at both commits and R2 serving the last verified release after a restart. Local build typecheck, ESLint and Prettier passed. [Files evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46350016450)
F3, F4 and G2 reproduced their expected failures. The new G3 control discards a completed verification and fails the exact release assertion. All four restored runs passed. [Controls evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46350019939)

checklist: pass
1. The receipt read authorizes the execution principal under the tenant/environment attempt lock. Verification must match that attempt's pointer, release and fence.
6. Customize activation and rollback share the receipt-based retry. Explicit recovery can verify a pending swap.
7. The two suites that pin UNVERIFIED or UNCONFIRMED both passed. The R2 test is unchanged.
8. The G3 mutation changes a TypeScript predicate. Every bound SQL parameter remains referenced.
Fix round 2 (WF1-check G1–G2) established staff-session lock order and READ COMMITTED swap evidence. G3 resolves its lost-ack stop. [Round-two record](https://github.com/rainerp-com/2rain-greenfield/blob/80befc68fb01fd35400568d29868a2d8a02363e7/docs/execution/packets/WRITE-FENCE-1.md)
First-tenant obligations remain recorded in the [round-one record](https://github.com/rainerp-com/2rain-greenfield/blob/e33486c7a2bd2a611e7be7b91f600ce12d5aa674/docs/execution/packets/WRITE-FENCE-1.md) and the [lock-order exceptions](../../design-notes/WRITE-FENCE-1.md#lock-order--one-order-everywhere-a5-fix-round-lead-c2).
