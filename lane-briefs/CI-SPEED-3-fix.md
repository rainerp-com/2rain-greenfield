FIX LANE CI-SPEED-3. Continue branch packet/CI-SPEED-3 from its current tip (git fetch origin; git switch packet/CI-SPEED-3; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/CI-SPEED-3.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS: F1 and F2 are both required. F2: compare the source run's merge commit tree with a local git merge-tree --write-tree of base and P and refuse on any difference or error. Also now: read every page of the dispatch listing (or refuse beyond the first); controls for the four sub-checks that have none; an unreadable event file falls back to the normal run; the guard also sees a reader that walks docs/ or is imported from test/architecture. Merge origin/packet/BATCH-247 first. Correct the record's sentence about the node suites. THE OWNER STILL DECIDES whether this lands: the record keeps saying so. No workflow dispatch.

===== REVIEW =====
VERDICT: REVISE 6aefa19be

Independent Critical read of origin/packet/CI-SPEED-3 at 6aefa19be against 21f7f0947. Read-only (git show / diff / grep); nothing was executed, no GitHub call was made. The owner decides whether this lands; this verdict only informs that.
Two small defects, both fixable in minutes, neither able to put unpassed code on main. With them fixed I would say ACCEPT. Everything else holds.

## Findings, worst first

### F1 (medium) — the guard against full-only record readers has a blind spot: integration and agent tests
`test/architecture/pr-records-reuse.test.ts:539-545` lists `test/integration/` and `test/agent/` as quick directories and skips them. They are not quick: `node-suites` runs `test:integration` and `test:agent` only when `tier == 'full'` (ci.yml, node-suites steps "Run integration tests" / "Run agent tests"). The escape hatch `fullOnlyArgv.has(path)` (`:613`) does not help, because both producers belong to the `node-suites` job, which is in `QUICK_JOBS`.
Scenario: someone adds an integration test that reads `docs/execution/packets`. The guard stays green, a records-only head reuses, and that test never sees the new record on the PR. The queue would run it.
Today no integration or agent test reads records (grep: only `docs/execution/evidence` output defaults), so nothing is wrong yet; the guard just does not guard what claim 6 says. The record's "node suites still run on the new head" is also only true for the compiler tests.
Smallest fix: remove `test/integration/` and `test/agent/` from `QUICK_DIRECTORIES`; correct the record sentence.
Two smaller gaps in the same guard, worth a line each: (a) it matches the word `packets` only, so a full-only reader that walks all of `docs/` or `docs/execution/` is not seen (none exists today); (b) a full-only file that imports a reader living in `test/architecture/` (for example `record-claim-fidelity.ts`) is not seen, because only the three scripts are named (no such import exists today).

### F2 (medium) — the source run is bound to the merge commit's parents, not to its content
`lookupPrReuse` accepts a run whose title names a commit M with parents exactly [base, P] (`pr-records-reuse.mjs:189-195`), dispatched from P or the base with the same ci.yml. It never checks that M's tree is the real merge of base and P.
Scenario (needs write access and intent): craft a commit with parents [base, P] and any tree (tests gutted, ci.yml unchanged), push it anywhere, dispatch `tier=full, merge_sha=<that commit>` on P's branch. `ci-selection.mjs:256-270` accepts it (two parents, one is the branch head, same ci.yml), the run is green and titled `CI full · <that commit>`. A records-only commit on P then reuses it: the PR shows a green gate for code that never passed.
This is mostly inherited, not new: the same dispatch already seems able to put a green "CI gate" check on P itself today. The packet extends it to the next head and makes it look like an ordinary reuse. The merge queue still tests the real merge commit and refuses.
Smallest fix: the commit lookup already returns `tree.sha`; compare it with `git merge-tree --write-tree <base> <P>` in the checkout and refuse on any difference or error (the record lists this as a follow-up; it should be in). Better still, make `ci-selection.mjs` refuse a dispatched `merge_sha` whose tree is not that merge, which closes the inherited hole too.

### F3 (low) — a red run can be missed when a head has more than 100 completed dispatches
The listing is one page of 100 (`:161`). The "red run is not outvoted" rule reads only that page. Unrealistic for a PR head, possible for a base SHA over time. Fix: page, or refuse when the page is full.

### F4 (low) — conditions without their own control
Controls exist for each of the seven conditions and each is genuine (checked: the mutation removes the property and the named assertion fails). Not separately controlled: the ci.yml blob check (`:203`), the `run.head_sha` binding (`:185`), `parents[1] === candidate`, and the not-outvoted rule. Each has a test, none has an expected-red.

### F5 (low) — an unreadable event file fails the select job instead of running normally
`JSON.parse(readFileSync(GITHUB_EVENT_PATH))` (`:267`) is outside the try. That is a red run, not a green one, and not realistic. Move it inside `decide`'s guard for consistency.

## The seven questions

1. Can unpassed code reach main, or a PR show green for code that did not pass?
   - Main: no. Nothing here is reachable from the queue or a main push (see 2).
   - PR gate: only through F2 (deliberate, write access) and, in future, F1. Otherwise no:
     - spoofed title: the run must be a `workflow_dispatch`, completed and successful, titled with a commit whose parents are exactly [this base, P], with head P or the base, and every job green including `Executed-file reachability (full M)`;
     - changed ci.yml: the source run's ci.yml blob must equal this run's (`:203`), tested both ways;
     - force-push: candidates come from walking the new head's own single-parent, records-only history, so an old head is simply not found;
     - moved base: parents[0] must be the current base SHA, and the checkout must be the merge of exactly that base and head (`:253`);
     - fork, queue, main, dispatch, explicit full, quick plan: refused first (`eligibleEvent`);
     - red or cancelled run of the same head on the same base: any bound run that is not fully green refuses (`:199-216`); a run still in progress is ignored;
     - job names: a renamed job can only make reuse stop firing, never fire wrongly. The two allowed skips match ci.yml exactly today.
   - Rename, deletion, symlink, executable bit, nested or non-Markdown path: refused by the raw-mode pattern (`:22`), per commit and on the endpoint diff.
2. Queue runs everything on the exact commit: yes. The new step has `if: github.event_name == 'pull_request'`; on `merge_group` its outputs are empty and the expressions fall through to the unchanged selection, which forces full for queue runs; `ci-gate.mjs` (unchanged) still refuses a queue run that is not full. `ci-selection.mjs`, `ci-gate.mjs`, `check-ci-results.mjs` are untouched.
3. Errors fall back to the normal run: yes for every git and API error (one try around the whole lookup, `:248-263`), an unreadable merge commit, a missing field, too many candidates. Exception F5 (fails red).
4. Guard: not sound as built — F1.
5. main-push-reuse unchanged: yes. `matchesFullRun` and `decideReuse` are untouched; the job paging and the fetch were moved into shared functions with the same requests; the step now also writes `promote=false`, which nothing reads for a main push (`promote` reads only `records_reuse` and `select`).
6. Controls genuine, no test weaker, no new permission: yes. `main-push.test.ts` changes one regex to the new expression (same assertion). The select job keeps `contents: read` + `actions: read`; the test asserts no write scope. See F4.
7. Clash with CI-SPEED-1 and CI-SPEED-2: textual overlap is ci.yml and `repository-hygiene.test.ts` only, in different regions (select job and one architecture list entry here; the PostgreSQL job, unit list and shard checks there). No logical clash: the source test is "every job green", independent of shard count or step names; the guard reads producer job names, which neither packet changes. Any ci.yml change in a PR simply stops reuse across it, which is correct.

## Not checked
- Nothing was run: the lane's 10/10, 6/6 and 8/8 red are from its record.
- The real GitHub API answers (field names, `head_sha` of a dispatch, whether an unreachable merge commit stays readable) — the tests use recorded answers written by the lane.
- Whether a manual dispatch's "CI gate" check really supersedes the pull-request one on GitHub (the "inherited" part of F2).
- Branch protection settings (that the queue is the only way onto main).
- No trial merge with CI-SPEED-1 or CI-SPEED-2.

## For the owner
It saves one full test run, about 35 to 60 minutes of waiting and roughly 1,700 runner-minutes, each time a pull request's only new change is the note that records its test result.
The worst that can happen is that a pull request shows a green tick for something that was not really re-checked, which costs one refused attempt in the merge queue, because the queue still tests everything on the exact commit before it becomes main.
My recommendation is to land it after two small fixes: widen the guard to cover the integration and agent tests, and check that the earlier run tested the true combination of the two branches rather than only its label.
