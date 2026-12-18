You are an INTEGRATION lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield), continuing work a laptop helper started; the laptop is now off and nobody will answer questions, so decide and record. Read AGENTS.md (binding) first.
HARD RULES: never push main; never force-push; never rebase a pushed branch; never weaken, skip or delete a test, control or limit; never raise a time limit (the 480 s shard budget and every per-test timeout stay); never `gh run rerun` a full matrix (dispatch a fresh run instead); no repo settings, no admin, no merge-queue bypass; never `git add -A` (add named paths); no secrets in logs. Shared-file conflicts: take the batch side of derived files, then `node scripts/regen-shared.mjs --after-merge <sha>`; never hand-edit package.json test lists.
RELEASE PINS: the hosted preflight does NOT run release-pinned tests. Any change to app.authored.json, a module definition.ts or apps/web/release/** moves pins (booking-slot v1/v2 replay digests, inventory-definition X9 root, test/fixtures/section-blocks-s1/golden-renders.json, logistics-discovery L68, module-press-law, db/schema.snapshot.json). Run those tests directly and re-derive, never guess.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. Typecheck needs NODE_OPTIONS=--max-old-space-size=5120.
CI FROM THE SANDBOX: first check whether `gh` works (`gh auth status`, or GH_TOKEN/GITHUB_TOKEN in env; export GH_REPO=rainerp-com/2rain-greenfield). If it does: hosted preflight is `gh workflow run evidence.yml --ref codex/hosted-preflight -f mode=preflight -f ref=<FULL_SHA>`; full CI is `gh workflow run ci.yml --ref <branch> -f tier=full -f expected_head=<FULL_SHA>` (about 25 min; poll with `gh run list --workflow ci.yml --branch <branch> --limit 3` every few minutes, log each poll). If gh cannot dispatch workflows, do NOT try to work around it: run the widest local verification you can (typecheck, eslint, prettier, unit, every PostgreSQL file the batch added or touched, `node scripts/regen-shared.mjs --check`, the architecture suite), push, and say plainly in the status file that CI was not dispatched.
STATUS FILE (this is how the orchestrator finds your result when the laptop returns): on a branch you create named claude/cloud-status-<YOUR-ID> (from origin/claude/lane-briefs), keep one file status/<YOUR-ID>.md, updated and pushed after every milestone: current head SHA of each branch you moved, run URLs and conclusions, root causes found, what is verified, what is NOT verified, what remains. Commit and push your work branch often; the session can die.

YOUR ID: FIX-243. TASK: make batch 243 pass full CI without weakening anything.
STATE: branch claude/batch-243 is at 71f535e13e9527bffbdc8342f523c263447fa48b (main 0c290775e plus five lanes: COMPILE-PERF-2, SANDBOXED-LOGIC-1, COMBINED-BUSINESS-1, CHANGE-KIND-SCAFFOLD-1, INVENTORY-FOR-CUSTOM-APPS-1). Hosted preflight was green; full run 50280373328 FAILED: (1) job "Unit tests" (155085168924) cancelled at about 25 min (a hang or the job time limit; the sandboxed logic-block tests were seen timing out when run beside other files); (2) PostgreSQL shards 116, 117, 118 (jobs 155085178304, 155085178465, 155085178359): test "the combined business publishes changes [0,5) / [5,9) / [9,13) through review and activation" timed out at 470000 ms each; (3) PostgreSQL shard 18 (job 155085172529) failed, cause not yet read; reachability and the CI gate failed only as consequences.
A laptop helper started the fix on branch claude/fix-243 (cut from 71f535e13). Start from origin/claude/fix-243, read every commit on it beyond 71f535e13 critically (one commit was reverted by its author; understand why before reusing the idea), and finish. The helper's own handoff note is appended at the end of this brief; treat it as a colleague's report, not proof.
WHAT DONE LOOKS LIKE: root cause known and fixed for each of the three failures (if `gh run view --log-failed --job <id>` works, read the real logs; otherwise reproduce locally: run the three combined-business publish tests under PostgreSQL in the sandbox and time them, run the unit suite the way the CI job does, find which file shard 18 runs from the shard manifest and run it). Allowed fixes: split oversized tests over more shards (new shards numbered contiguously, reachability and regen-shared kept consistent), fix what made publishing slow, fix a real hang. Not allowed: raising any limit, skipping, deleting, or loosening an assertion. Fallback if one lane cannot be made to pass: revert that lane's merge commit on the batch (INVENTORY-FOR-CUSTOM-APPS-1 is the lead and should stay if at all possible; COMBINED-BUSINESS-1 is the most droppable) and say so loudly in the status file.
WHEN VERIFIED LOCALLY: fast-forward claude/batch-243 to your head (plain push of claude/fix-243's tip to refs/heads/claude/batch-243; it must be a fast-forward), then, if gh works, dispatch the hosted preflight and, when green, a FRESH full CI run on claude/batch-243 with expected_head, and poll it to conclusion. If the full run fails, read the failing jobs, fix, and repeat (fresh dispatch each time, at most 3 full runs). Do NOT write packet records, open a PR or enqueue: the orchestrator does that. Final status file must give: batch head SHA, preflight URL, full run URL and conclusion, per-failure root cause and fix.


HELPER HANDOFF NOTE (FIX-243 helper):
# fix-243 handoff (2026-12-18, laptop closing)

Branch `claude/fix-243` pushed at `8e7590bacb3d4459f26da63c3922362f3ed89f11`, on top of `claude/batch-243` (`71f535e13`). `claude/batch-243` has NOT been fast-forwarded. No preflight has been dispatched yet.

## Root causes (failed run 50280373328)
- **Unit tests (cancelled):** no hang. The suite finished (2641 tests, 1418 s) 2 s after the 25-minute cap.
  - The runner was about 1.5x slow: every test ran about 1.49x main from minute one.
  - The batch also adds about 270 s to core: combined-business-compose (126 s), plus the COMPILE-PERF-2 identity subtests in the dist, handyman and logistics discovery files.
  - 3 real failures in `ai-builder-parity`, all cross-lane conflicts with AI-BUILDER-PARITY-1 from main:
    - SANDBOXED-LOGIC-1's `saveLogicBlock` form has no matrix row.
    - CHANGE-KIND-SCAFFOLD-1 moved drafter conversions into `change-kinds/*.ts`.
  - All logic-block tests passed on CI.
- **Shards 116-118:** too much work per shard. Not a hang; every batch published.
  - CI times: 88-157 s per batch, plus 167-197 s fixed setup (each file composes the chain quadratically from base).
  - The shards held 628, 687 and 776 s of work against a 470 s timeout.
  - No lane regression found.
  - COMPILE-PERF-2's chain applier is not used on this path. Drafts are one-step requests, and the test-side composer replays without it.
- **Shard 18:** a slow runner. `planner-map` took 419 s against 163-169 s on base; every interval ran 2.2-2.4x base, with install proxy 5.4 s against 3.0-3.2 s. Neither the file nor its helpers changed. No code fix.

## Commits on claude/fix-243
1. `36bb3e9f7`: parity matrix gains a `saveLogicBlock` row, and the via check reads the change-kind descriptors. 19/19 passed locally.
2. `97d49ae74`: worker deadline in thread CPU time. **Reverted by commit 6.**
3. `7974c6839`: moves dist, handyman and logistics discovery and combined-business-compose from unit core to unit walkthroughs. Covers package.json, reachability-producers and the hygiene lists, regenerated with `regen-shared`.
4. `fd2b76192`: splits combined-business publishing to 1-2 changes per shard.
   - publish-1..3 keep shards 116-118.
   - New publish-4..13 take one change each.
   - The stock and rental operating files install all 15 changes and publish none.
   - `combined-business-world` now allows `from <= to`.
   - Estimates 260-400 s, budget 480 unchanged, timeouts unchanged.
5. `2cc47a4b2`: renumbers the new shards to **122-131**, because the reachability test forbids gaps. Rental estimate becomes 320. **Batch 244 used 122 and must move its shard to 132.**
6. `8e7590bac`: reverts commit 2. An instrumented A/B showed the 50 ms window is consumed by the engine's own first-use compile, which is real worker CPU, so the CPU-time measure fixed nothing.
   - Wall-time and CPU-time workers both read 28-50 ms and 100-250 ms locally.
   - CI passed all 11 logic-block tests.
   - Finding for a follow-up packet: warm the engine before the guest clock starts. A prototype cut the window about 5x.

## Verified locally
- `regen-shared --check` clean.
- `check-expected-red` validate OK.
- Architecture tests: repository-hygiene 12/12, test-reachability 23/23 (after the renumber), test-lock-observability 20/20.
- Prettier clean.
- ai-builder-parity 19/19.

## Unverified / remaining
- Typecheck never finished locally (tsc ran out of memory). Hosted preflight covers it.
- (Update: these finished green after the handoff, 47/47: ci-tiers, evidence-on-demand, preflight, expected-red-live-target, logic-block-authority, run on 8e7590bac's tree.)
- No combined-business PG slice passed locally: publish-1 timed out at 493 s under load about 10, which proves nothing either way.
  - Suggest `evidence.yml mode=files` on real runners: publish-13, rental, publish-1.
- Expected-red `--run` controls not run.
- The applier-vs-full-replay digest difference in composeBusinesses is unexplained, not a confirmed defect.
- The COMBINED-BUSINESS-1 packet record's shard table is stale.
- Next steps:
  1. Dispatch preflight on `8e7590ba…`.
  2. Fix until green.
  3. Fast-forward `claude/batch-243` (`git push origin <sha>:refs/heads/claude/batch-243`).
  4. Write `combined243-head` and `preflight243-url`.
- Worktrees `/home/rvham/2rain-fix243` and `/home/rvham/2rain-bisect243` (scratch) can be removed.

ORCHESTRATOR NOTE 13:38Z: the hosted preflight for 8e7590bacb3d4459f26da63c3922362f3ed89f11 was already dispatched from the laptop: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50306641457 . Read its result (gh run view, or the public run page) before dispatching another. The helper later reported the five outstanding architecture tests passed 47/47 on that tree; only typecheck has no local result.
