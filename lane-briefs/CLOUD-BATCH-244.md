You are an INTEGRATION lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield), continuing work a laptop helper started; the laptop is now off and nobody will answer questions, so decide and record. Read AGENTS.md (binding) first.
HARD RULES: never push main; never force-push; never rebase a pushed branch; never weaken, skip or delete a test, control or limit; never raise a time limit (the 480 s shard budget and every per-test timeout stay); never `gh run rerun` a full matrix (dispatch a fresh run instead); no repo settings, no admin, no merge-queue bypass; never `git add -A` (add named paths); no secrets in logs. Shared-file conflicts: take the batch side of derived files, then `node scripts/regen-shared.mjs --after-merge <sha>`; never hand-edit package.json test lists.
RELEASE PINS: the hosted preflight does NOT run release-pinned tests. Any change to app.authored.json, a module definition.ts or apps/web/release/** moves pins (booking-slot v1/v2 replay digests, inventory-definition X9 root, test/fixtures/section-blocks-s1/golden-renders.json, logistics-discovery L68, module-press-law, db/schema.snapshot.json). Run those tests directly and re-derive, never guess.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. Typecheck needs NODE_OPTIONS=--max-old-space-size=5120.
CI FROM THE SANDBOX: first check whether `gh` works (`gh auth status`, or GH_TOKEN/GITHUB_TOKEN in env; export GH_REPO=rainerp-com/2rain-greenfield). If it does: hosted preflight is `gh workflow run evidence.yml --ref codex/hosted-preflight -f mode=preflight -f ref=<FULL_SHA>`; full CI is `gh workflow run ci.yml --ref <branch> -f tier=full -f expected_head=<FULL_SHA>` (about 25 min; poll with `gh run list --workflow ci.yml --branch <branch> --limit 3` every few minutes, log each poll). If gh cannot dispatch workflows, do NOT try to work around it: run the widest local verification you can (typecheck, eslint, prettier, unit, every PostgreSQL file the batch added or touched, `node scripts/regen-shared.mjs --check`, the architecture suite), push, and say plainly in the status file that CI was not dispatched.
STATUS FILE (this is how the orchestrator finds your result when the laptop returns): on a branch you create named claude/cloud-status-<YOUR-ID> (from origin/claude/lane-briefs), keep one file status/<YOUR-ID>.md, updated and pushed after every milestone: current head SHA of each branch you moved, run URLs and conclusions, root causes found, what is verified, what is NOT verified, what remains. Commit and push your work branch often; the session can die.

YOUR ID: BATCH-244. TASK: finish integrating batch 244 on branch claude/batch-244 and get it verified.
STATE: a laptop helper built claude/batch-244 from batch 243's head 71f535e13 and merged, in order: COMPILE-PERF-3 (8eea4343a), BILLING-RULES-REDO-1 fix (0ebfb5153), JOB-PROFITABILITY-2 (2db434742), INTERCOMPANY-2 (157b9032a), OWNER-ACTIVATION-2 (6d8706b7c), BUILTIN-LINKS-1 (4aabcdd30), FIXED-ASSETS-1 (bc3d275f0), then merged origin/main (0c290775e), re-pinned release-derived values and re-derived db/schema.snapshot.json. Its handoff note is appended at the end of this brief; treat it as a colleague's report, not proof. Start from origin/claude/batch-244.
REMAINING: (1) if not already merged, merge the eighth lane origin/packet/RATED-SOURCES-1 at 82c2775c1 (it carries BILLABLE-SOURCES-1; its ladder rungs 127/128 collide and must be renumbered to the next free rungs; migrations take the next free numbers). (2) Batch 243 is being repaired by another cloud lane (FIX-243) that will fast-forward origin/claude/batch-243 past 71f535e13 and may add or renumber PostgreSQL shards (the helper expected new combined-business shards numbered 122-131). Until that lands, keep batch-244's new PostgreSQL files out of shards 116-131. Every 10 minutes `git fetch origin claude/batch-243 claude/cloud-status-FIX-243`; when claude/batch-243 has moved AND FIX-243's status file says it is verified, merge it into claude/batch-244 and re-wire shards after it (contiguous numbers, `node scripts/regen-shared.mjs`). If after 3 hours it has not moved, finish against 71f535e13 and say so. (3) Re-derive every release pin, the schema snapshot and any expected-red control a merge moved; run every PostgreSQL test file the eight lanes added or touched, the unit tests they touched, typecheck, eslint, prettier, the architecture suite and `node scripts/regen-shared.mjs --check`. (4) Push claude/batch-244 (plain push). If gh works: dispatch the hosted preflight on the head and report it. Dispatch a full CI run on claude/batch-244 ONLY after FIX-243's status file shows batch 243's own full run green and you have merged that head; poll to conclusion; on failure read the jobs, fix, fresh dispatch (at most 3). Do NOT write packet records, open a PR or enqueue. If one lane cannot be made to pass, revert that lane's merge and say so loudly in the status file.


NOTE FROM THE FIX-243 HELPER: its new combined-business shards are numbered 122-131, so batch 244 must move its own shard 122 to 132 or later once the fixed batch 243 is merged. No batch-244 helper note arrived; read the commits on origin/claude/batch-244 (tip 1c31414e1) instead, and check with git merge-base --is-ancestor whether 82c2775c1 is already merged.


ORCHESTRATOR CORRECTION (overrides REMAINING item 1 above): do NOT merge RATED-SOURCES-1. The helper found the language-coverage check runs out of memory with it (it carries UNIVERSAL-CALCULATIONS code whose recursive terms blow up the coverage walker; a separate lane, COVERAGE-RECURSION-1, is fixing the tool). Batch 244 is the seven merged lanes only. Also rerun the UPGRADE-1 expected-red control the helper re-pointed at sandbox-chain.ts; its one reproduction run failed under laptop load.

HELPER HANDOFF NOTE (batch 244 helper):
# Batch 244 handoff (2026-12-18, laptop closing)

Branch `claude/batch-244` on origin, head **1c31414e10c55500f863af6739956f5deb5c2dca**. The tree is clean and pushed (plain push).
Cut from batch-243 at 71f535e13. origin/main 0c290775e (PR 345, docs) is merged, with no file change.

## Lanes
Merged, one merge commit each, in order:
1. COMPILE-PERF-3 8eea4343a
2. BILLING-RULES-REDO-1 0ebfb5153
3. JOB-PROFITABILITY-2 2db434742
4. INTERCOMPANY-2 157b9032a
5. OWNER-ACTIVATION-2 6d8706b7c
6. BUILTIN-LINKS-1 4aabcdd30
7. FIXED-ASSETS-1 bc3d275f0

**RATED-SOURCES-1 82c2775c1 is NOT in.** The trial merge's conflicts were resolvable, but language coverage (`test/helpers/preflight-language-coverage.ts`) runs out of memory. It hit the limit on the merged tree after about 11 minutes, and on the lane tip alone it reached 3 GB and timed out at 900 s.

The lane carries UNIVERSAL-CALCULATIONS-1/2. Their recursive NumberTerm/DerivedTerm/DerivedCondition types (least, greatest, round, conditional, dayCount) blow up the path count in `deriveClosedAxes` (test/helpers/language-conformance-ledger.ts). That needs a fix in the ledger machinery, not an integration edit, so I left the lane out. UNIVERSAL-CALCULATIONS-1 also has no decisions file.

## Renumbered and moved
- Migrations:
  - 0186_ledger_record_profitability_own, 0187_ledger_statements, 0188_open_item_line_cost_object (JP-2)
  - 0189_ledger_intercompany_gateway (IC-2)
  - 0190_staff_activation_give_ups (OA-2)
  - 0191_fixed_asset_register (FA-1)
- Rung: LINE_COST_OBJECT_OPERATION_READER 127 → 130. BILLING-RULES-REDO-1's record text was changed 127 → 128 to match its source.
- New PostgreSQL shard **122**, fully wired (ci.yml, run-matrix.sh, package.json, producers, lock test). It holds staff-owner-activation-recovery (240 s) and builtin-links (240 s), 480 s in total.
- Files moved out of shards 116–121, which now hold exactly batch-243's files:
  - open-item-line-cost-object → 115 (450 s)
  - ledger-statements → 111 (460 s)
  - ledger-intercompany-gateway → 6 (476 s)
  - ledger-intercompany → 4 (480 s)
- No shard is over 480 s.

## Re-derived
- Release app.authored.json and app.compiled.json, regenerated after JP-2 and after IC-2 (`--check` OK).
- Booking-slot v1/v2 replay digests.
- inventory-definition X9 release root.
- SECTION-BLOCKS-s1 goldens: only the release hash and root changed.
- db/schema.snapshot.json, taken from evidence.yml snapshots run 50296323405 at 8a4c6c83a. The fresh-tenant replay snapshot came out identical.
- Coverage decision written: `decisions/JOB-PROFITABILITY-2.json`. One entry is marked unobserved: `openItemPostings[].counterRole.costObjectLink.$presence`.
- Expected-red control UPGRADE-1 `upgrade-replayed-as-separate-drafts`, re-pointed to packages/customization/src/sandbox-chain.ts. COMPILE-PERF-3 moved that code. Validate now passes (3988 entries).

## Test results (local)
Passing:
- regen-shared --check
- language coverage: nothing to commit
- prettier and eslint on changed files
- 176/176 tests: hygiene, reachability, tenant-completeness, learn-tour, gateways, surface, ci-tiers, preflight
- lock-observability 20/20
- module-press-law 75/75
- surface-data-binding 163/163 after the golden regeneration
- the lanes' unit tests
- booking-slot and inventory replay tests
- discovery steps: L68 and L69 pass

Cold-compile subtests hit the 90 s sandbox timeout on this laptop. The lane tip fails the same way, and no limit was changed. They are: compile-perf-combined cold, logistics/handyman every-step cold, and booking-slot "lifecycle on the owner type".

**typecheck ran out of memory locally** at the default 2 GB heap; hosted preflight uses 5380 MB.

`--run` of the re-pointed UPGRADE-1 control said "kill test does not pass with production restored". That run overlapped the architecture suite. The same test passed alone right after, so rerun the control on a quiet runner.

No PostgreSQL test files were run locally.

## Remaining
1. Merge the fixed batch-243. It had not moved: origin/claude/batch-243 is still 71f535e13. When it moves, merge it and take its side for the shard and test-list files. Then run `node scripts/regen-shared.mjs --after-merge <pre-merge head>`. Renumber shard 122 if the fixer added a shard with that number.
2. Optionally retry RATED-SOURCES-1 after a fix to the coverage walker.
3. Dispatch the hosted preflight: `gh workflow run evidence.yml --ref codex/hosted-preflight -f mode=preflight -f ref=<full head>`. Iterate until green. Write $m/combined244-head and $m/preflight244-url.
4. Rerun the UPGRADE-1 control (`bash scripts/check-expected-red.sh --run upgrade-replayed-as-separate-drafts`).
5. Remove the scratch worktree /home/rvham/wt-cp3 (`git worktree remove --force` from /home/rvham/2rain-mapping-codex).

Local PostgreSQL shared the Docker engine with two containers that are not mine (two-rain-customize-36870 and two-rain-demo-36869, up about 22 h); I left them running.
