FIX LANE FIXED-ASSETS-WIRING-1. Continue branch packet/FIXED-ASSETS-WIRING-1 from its current tip (git fetch origin; git switch packet/FIXED-ASSETS-WIRING-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/FIXED-ASSETS-WIRING-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). One short round:
 1. The blocker: an asset can be scrapped with no sale proceeds. Fix it and add the product test (review shows the loss, confirm posts it, register and ledger agree) plus a control.
 2. Low 1: the run apply takes the company's ledger row FOR SHARE, so a run confirmation and a Close cannot cross; test it with two sessions.
 3. Low 2: a withdrawn asset shows no net value and says withdrawn.
 4. Because zero proceeds was missed, walk every optional input of the four Tasks and test each with and without a value.
 Do not merge other branches. Re-run the packet's suites and the touched controls.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 8d5b025a625b04959a2311aa80b682a73be87e36

# FIXED-ASSETS-WIRING-1 — round 2 confirm of the fix round

Read `git diff 7b26db723..8d5b025a6` (code head `5ab8ecc1b`) against round 1 and the rulings, by reading only: no test, no pnpm, no hosted run. One blocker, introduced by the fix round, with a one-line fix. Everything else in round 1 is closed and the rulings are met.

Line numbers are `db/migrations/0201_fixed_asset_gateway.sql` at `8d5b025a6` unless a file is named.

## Blocker

### 1. The disposal review fails whenever there are no sale proceeds, so an asset cannot be scrapped from the page
- Where: `0201:497` declares `proceeds_account record`; it is assigned only inside `IF proceeds > 0` (`0201:560-565`); `0201:571` then reads `proceeds_account.code` and `.label` unconditionally.
- Scenario: the owner opens "Dispose of asset", types the asset number and a day, leaves proceeds empty (a machine thrown away) and presses Review. PL/pgSQL raises `record "proceeds_account" is not assigned yet`. The review step turns that into "The review could not be read. Try again." It fails every time, so the gain or loss is never bound and the Task cannot be confirmed. The apply itself (`0201:831-852`) handles zero proceeds correctly; only the review is broken. Typing a token 0.01 proceeds is the only way through, which posts a wrong figure.
- Why it was missed: every disposal review in `test/postgres/fixed-assets-product.test.ts` (lines 827-876) uses proceeds 700.00 with an account. The TypeScript side already expects a null code (`typeof result.proceedsCode === 'string'`), so the intent is clear.
- This is from reading, not a run; the PL/pgSQL rule (a field of a never-assigned `record` is a run-time error) is not in doubt.
- Smallest fix: replace the record with two text variables (`proceeds_code text; proceeds_label text;`, selected `INTO` inside the `IF`), or assign `SELECT NULL::text AS code, NULL::text AS label INTO proceeds_account` before the `IF`. Add one assertion: a dispose review with no proceeds returns the loss and a null proceeds code.

## Confirmed fixed (round 1 findings and rulings)

- **Replay after a reversal posts nothing.** Each run line stores the generation it will post (`0201:105`, set at `0201:744-750` under the asset locks). `fixed_asset_open_lines` (`0201:370-383`) lists a line only while no row of that generation exists, live or reversed. `fixed_asset_run_post` (`0201:792-799`) returns a live row of that generation and refuses `reviewChanged` for any other next generation. No clock is compared.
- **Generation cases walked through:** run, reverse, replay (nothing listed); run, reverse, new run at generation 2, replay of either (nothing); two runs of one month both at generation 1, the second posts and the first's line is spent, and stays spent after a later reversal; a reversal while a run is half posted (the reversed line is spent, the unposted line still posts once, a new run takes the reversed asset at generation 2). I found no path that posts twice or re-posts a corrected month.
- **Unfinished runs are visible and stop Close.** The run review lists them outside the digest (`0201:420-427`); the trigger `fixed_asset_close_guard` (`0201:806-826`) refuses a forward move of closed-through and names the run, month, time and count. It reads without taking locks, so it cannot deadlock; Reopen and books start are untouched.
- **No permanent block found.** A line stops counting once its generation is posted by anyone, or the asset is disposed of or withdrawn. An inactive account: reactivate it, or dispose within the month. An earlier month reversed and then closed: Reopen. The confirming person gone: anyone with the permission runs the month again. A release changed after the confirmation: the old run's lines refuse `ledger.staleRelease` for good (`0201:785-787`), a replay by the same person reports `runIncomplete`, and a fresh review under the new release posts the same generation and spends the old lines. The month is not left unclosable; the Close message tells the person to review and confirm the month.
- **Unexpected line errors** are recorded and the loop goes on (`packages/postgres-provider/src/ledger-capability-executor.ts:423-447`); tested with an injected fault.
- **`run_post` head checks** added: live company and the run's own release and fence (`0201:784-787`).
- **Free-text record inputs** are gone from the Task, the apply's key list and the argument list; the asset is its own record (`0201:689`).
- **Withdrawal.** Marked once under the asset row lock, only with no live depreciation and no disposal (`0201:468-476`, `0201:665-677`); history and row kept. A withdrawn asset takes no depreciation row (insert trigger `0201:180-187`) and no disposal (the row guard refuses the update at `0201:167`, which rolls the entry back). It drops out of the run plan, the digest, open lines and the Close guard.
- **Changed 0191 bodies.** `fixed_asset_register` differs from 0191 by one predicate (`0201:254`); `fixed_asset_source_guard` by one (`0201:205`); `fixed_asset_guard` allows exactly one of disposal or withdrawal, each set once, with every other column unchanged (`0201:161-176`). `CREATE OR REPLACE` keeps owner and privileges. The partial unique index (`0201:156-157`) replaces the constraint found by `SELECT ... INTO STRICT` on both columns; no foreign key referenced the old one.
- **In-service month.** Refused when its month is before the first open month, in review and apply (`0201:457-464`, `0201:600`, `0201:684`); a closed-through or books start in mid-month resolves to the right month.
- **Put-in-service review** needs `journal_read` and shows only debits on fixed-asset accounts (`0201:589-598`). The dispose review applies the engine's order rules and shows the proceeds account (when there are proceeds; see the blocker).
- **Grants.** No grant added in the fix round. Every new function is revoked from PUBLIC; the trigger function is a definer with `search_path` set and takes tenant, environment and company from the row.

## Controls

All 14 mutate text that is present once at the tip and name real subtests. `fa-wiring-replay-spent` targets the open-lines predicate (the Close guard's copy is indented differently, so the text is unique); with it applied the second guard in `run_post` still refuses, which is what its kill message asserts. `fa-wiring-run-principal` is anchored on the `run_post` copy of the check. `fa-wiring-engine-amount` and `fa-wiring-dispose-gain` mutate 0191, whose `fixed_asset_depreciate` and `fixed_asset_dispose` are not redefined. The two moved controls (`fa-source-void-guard`, `fa-accumulated-not-cost`) correctly point at 0201, where the live bodies now are; no other FIXED-ASSETS-1 control sits in a redefined body. No false control found. I did not run them.

## Low (do not block)

1. A run confirmation and a Close can cross. The run apply reads the closed flag without holding the company's ledger row (`0201:725-730`), and Close takes that row FOR UPDATE. If both commit together the month ends up closed with an open run line: its posts refuse `ledger.closedBooks`, and every later Close is refused naming that run until the month is reopened. Announced and recoverable. Fix: take the `ledger_companies` row FOR SHARE in the run apply after the asset locks and before the plan.
2. The register shows a withdrawn asset's net value as its full cost (`0201:441-445`); show 0.00 as for a disposed one.
3. "A withdrawn asset is never disposed of" rests on the row guard at `0201:167` and has no control of its own.
4. Follow-up 3 in the record still stands: Close does not wait for a month that is due with no run at all.

## Merge hazards

1. `origin/packet/ACCOUNTING-WIRING-2` is now `5d4166341`; this branch sits on its older `b6a15e206`. Both changed `apps/web/release/app.compiled/index.json`, `db/schema.snapshot.json` and `CLASSIFIED` in `expected-red-live-target.test.ts`. ACCOUNTING-WIRING-2 also replaced its compiled release file and changed `apps/web/src/surface-composition.ts` and `0200_bank_completion_review.sql`. Mechanical: merge its tip, recompile, regenerate the snapshot, recount `CLASSIFIED`, re-record the X9 pin. I did not read its `surface-composition.ts` change against the Task page flow.
2. `origin/claude/batch-246b` is at `f835d1172` (`d772dd70d` is its parent's parent) with migrations 0200 to 0202 and neither ACCOUNTING-WIRING-2 tip. This branch's `0200_bank_completion_review` and `0201_fixed_asset_gateway` both renumber (0203 and 0204 if they land in that order). The renumber touches 12 entries in this packet's manifest, the two moved entries in `fixed-assets-1.expected-red.json` and the pinned comment.
3. Shard: `postgres-116` holds 260 s on batch-246b; with this file's 110 s it is 370 s of 480. Fits.
4. Demo manager: `localDemoOwnerWithheld: true` is set, and the first subtest now checks the full role only, so batch-246's stand-in rule does not turn it red.
5. Task cap: the company page is still at exactly 24.

## Not checked

- Nothing was run. Full CI, Playwright and the full-replay snapshot are unverified, as the lane says.
- `db/schema.snapshot.json` not read line by line.
- The unit test file `fixed-asset-review.test.ts` and the review step's wording were skimmed, not traced.
- The Close apply's handling of the trigger's message beyond the test's regular expression.
