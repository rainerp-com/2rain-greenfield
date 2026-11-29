# MERGE-QUEUE-1 — Full CI on the cumulative merge-group commit

- **CI tier:** full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46249239253 (TRAIN-AK train full)

- Built on `packet/MERGE-QUEUE-1`. The orchestrator owns the Critical read, PR run citation and queue pilot.
- Every merge group and queue ref requires full reachability. A successful full promotion can satisfy the gate on pull requests and workflow dispatches outside the queue. Main may reuse a successful exact-SHA queue attempt with its named full reachability job.
- Train rules retain the red-main check and refuse commits reachable from live main queue refs. Migration and rung PRs use trains until control 4 is green and HOT-FILES-1 lands on main.
- Both original evidence runs passed at tested SHA `ee221c538652b44cf09d995e79a4d3b63a8b87ac`. [Four architecture files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46238629243) · [Seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46238635196).
- Review fixes at `335a1af9181e90ee27c289fb920efb3c6b438af0` accept dispatch promotion outside the queue and fail pending tier declarations on queue refs even in build mode. Both runs passed at that SHA. [CI tier architecture file](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46239679956) · [Seven expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46239683412).
- Test it yourself with `node --import tsx --test test/unit/merge-queue.test.ts`. Review skipped and cancelled dependencies, attempt and SHA binding, and shared packet ancestry.
- Owner settings in Settings → Rules → Rulesets. Target `main`, enforcement **Active**, require a pull request, **0** required approvals. Require **CI gate** from workflow **CI**, with “Require branches to be up to date” **off**.
- Require merge queue, merge method **MERGE** (merge commit), build concurrency **2**, minimum group size **1**, maximum **2** for the pilot and at most **3** afterward, wait **5 minutes**, status check timeout **60 minutes**, only merge non-failing pull requests (**ALLGREEN**).
- Block force pushes and deletions on main. Grant only the orchestrator’s repository-admin account bypass for the checked train fallback through the pilot. Lanes never push main, use `--admin` or use bypass.
- Pilot two non-Critical PRs. Verify both records landed, each merge has main first and exactly two parents, main equals the green merge-group SHA and the push summary cites reuse. Stop and report a topology mismatch.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MERGE-QUEUE-1", "base": "91c2ffd609b0532dde314952d007391715de1826", "head": "335a1af9181e90ee27c289fb920efb3c6b438af0", "changedPaths": [".github/scripts/ci-gate.mjs", ".github/scripts/ci-selection.mjs", ".github/scripts/main-push-reuse.mjs", ".github/workflows/ci.yml", "AGENTS.md", "docs/execution/evidence-on-demand.md", "package.json", "scripts/check-merge-window.mjs", "scripts/check-record-ci-tier.mjs", "test/architecture/ci-main-push.test.ts", "test/architecture/ci-tiers.test.ts", "test/architecture/main-push.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/MERGE-QUEUE-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/unit/merge-queue.test.ts"], "symbols": [{"path": ".github/scripts/ci-gate.mjs", "name": "passesGate"}]}
```
