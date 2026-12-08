VERDICT: FIX — 1 item, small, then MERGE. P1 and P2 are closed and the shard move is consistent; the P2 fix itself added one new hazard (F1).

1. packages/postgres-provider/src/line-stock-draft.ts:601-603 — the new permission probe runs inside the open transaction
   of :565, so every first Take holds two connections of the runtime pool at once.
   Scenario: the pool is `max: 6` with no connection timeout (apps/api/src/pilot-composition-root.ts:54-56). Take's
   prepareAuthorization opens a transaction (:565), reads the record's owners, and then awaits r.mayPrepareInCompany(owner)
   before the transaction ends. That call is previewTaskEligibility -> PostgresCurrentPolicyGateway.authorize
   (semantic-operation-gateway.ts:1476-1481, current-policy.ts:246-258), which, with no locked client, opens its own
   withTrustedRequestTransaction on the same pool. Six people press Take in the same few milliseconds: each holds one
   connection and waits for a seventh that never frees. Those six requests hang and every other request on the API queues
   behind them. Below six it is only a second connection per Take.
   Why I call it a defect and not a note: request-context.ts:51-53 states the rule ("one request never holds two
   connections and a full pool cannot deadlock"), current-policy.ts:240-246 repeats it, and the precedent this call was
   copied from makes the probe after its lookup transaction has ended (inventory-posting-capability-executor.ts:255-275,
   probe at :204). Before this fix round the Take's prepare used one connection.
   How often: every unpinned first Take runs the probe (a replay returns at :584 first). I found no `recordCompanyId` in
   apps/web/src or apps/api/src, so I take every Take from the app to be unpinned. The hang itself needs six at once on
   one API process, which is unlikely for one small tenant; I did not run it.
   Fix: return the owners from the transaction and do the pin / mayPrepareInCompany selection after it closes. No lock is
   held by that transaction (plain SELECTs), so nothing is lost by ending it first.

Confirming review of fix round 1, origin/packet/PARTS-FROM-STOCK-1 at f281168ee (contains all of origin/main).
Method: read-only, from a git archive in /tmp/claude-1000/mythos-work/parts-confirm. Nothing was run (no pnpm), so every
statement is from reading the code. I did not open CI run 47731926621 or the control run 47729092277 myself. The controls
ran on 64ee6088c; between that commit and the tip the two line-stock provider files, canonical-model/line-stock.ts,
apply/lifecycle.ts, both test files and the expected-red file are byte-identical (same blob hashes). Only
module-runtime-interpreter.ts changed (the #210 merge), and no P1/P2 control mutates it.
Commits read: da6cdb9f6, 3a4235484, c89eccd32, 0056f18f2, f4a0d32c5, 64ee6088c, f281168ee, and the shard move in 7200f8c77.
File:line are in the tip.

=====================================================================
P1 — hand move into Ready: CLOSED
=====================================================================
- Compile, activation, load: packages/canonical-model/src/line-stock.ts:304-333 fails `lineStock.handMove` for any active
  transitionStateEffect operation on the slip's or return's machine unless it goes Ready -> Discarded. It sits inside
  lineStockDeclarationProblem, which documentPostingReleaseProblem calls (compiler/src/document-posting-admission.ts:158);
  that function is imported by compiler.ts (compile), release-repository.ts (activation) and request-runtime-view-service.ts
  (load). The three call sites were not changed by the fix; the new reason rides on them.
- Apply: packages/customization/src/apply/lifecycle.ts:58-65 refuses extendLifecycle with any transition on a minted slip or
  return ("Parts slips are made ready only by Take."). States-only extensions are still allowed; they add no move.
- Drafter: extendLifecycle is still a kind the model may emit, but a draft is only kept after its candidate is built and
  compiled (postgres-provider/src/customization-service.ts:1345-1349 and :1737-1741: refused and compiler-rejected requests
  leave nothing behind), and the candidate build applies the chain with applyCustomizationPatches (customization/src/
  candidate.ts:86-99), where the refusal above fires. So the drafter cannot produce a stored proposal for it. I read this
  path, I did not see a test that drafts one.
- Ready -> Discarded cannot be abused to re-enter Ready: the allowed move only leaves Ready, and Discarded -> Ready (review
  scenario 2) is refused at apply and at compile. The rule matches states by label, which is safe here because a published
  lifecycle is add-only (lifecycle.ts:31-37: labels and ids are never touched) and I found no patch kind that relabels a
  state. The only other mint of a transitionStateEffect (lifecycle.ts:491, declareLifecycle) refuses a type that already has
  a lifecycle (:381-389).
- Controls: lsk-p1-apply-refusal and lsk-p1-declaration-handmove mutate exactly those two lines and the unit test
  (test/unit/line-stock-customize.test.ts:690-760) asserts both Draft -> Ready and Discarded -> Ready at apply and the
  injected operation at the declaration check, for slip and return.

=====================================================================
P2 — company scoping: CLOSED (apart from F1 above)
=====================================================================
Every query the review listed now carries the company:
- line-stock-guard.ts:285-291 line's parent (id + company; at most one row); :298-304 host lock; :204-216 waiting slips and
  returns (both arms).
- line-stock-draft.ts:240-247 host lock (rows[0] is now the one row of the key); :280-291 stale slips and returns; :313-330
  still waiting (both arms); :373-381 lines; :391-411 taken (slip, slip-line join and the return sub-select); :450-455 count.
- line-stock-draft.ts:585-604 (the company lookup in prepareAuthorization) is still ID-only by necessity, but no longer takes
  rows[0]: a served address picks that company only if a stored live row has it, otherwise exactly one live row the person
  may prepare in; anything else is "Unavailable".
The company is the write's stored company, not a free request value:
- Guard: module-runtime-interpreter.ts:4063-4068 passes editCompany (set from readRecordCompany at :2431-2444 for every
  non-create write on a company-owned type), else the create's own legalEntityId system input (the company the row is stored
  with), else a fresh readRecordCompany. A create in company B naming A's record as parent finds no host in B and is skipped
  by the guard; A's Take never reads B's line.
- Draft: the company comes from the receipt (replay) or the stored rows; the request's recordCompanyId only selects among
  stored owners, the same doctrine as the interpreter (:3969-3979), and authorization is still decided for that company.
  The probe asks the same operation's permission for that company that the gateway decides afterwards; I found nothing that
  makes it stricter, so a person who could Take before can still Take.
The item join at draft.ts:374-375 is by ID only; the item type is tenant-wide (packages/domain/src/catalog/definition.ts:278),
so there is no second company's row to join.

C5 and its controls (test/postgres/line-stock.test.ts:506-649):
- lsk-p2-guard-line-company: without the predicate the guard takes company B's archived copy of the line, finds no host in
  A and lets the 4 -> 6 change through; the test expects LINE_STOCK_SLIP_WAITING for RP-C5A/1. Red for the declared reason.
- lsk-p2-guard-waiting-company: without it A's line change is refused naming B-SLIP/1; the test expects success. Declared.
- lsk-p2-draft-lines-company: without it A's Take reads B's live line of 9; the slip insert fails or carries B's line.
  Declared ("semantic operation execution failed|only A's line"); this also answers the review's open question (c).
- lsk-c1 was re-pointed at the new two-line lock text, which is unique in the file.

=====================================================================
Shard 63
=====================================================================
Consistent in all nine places of review section D: test file tag, package.json :34 :43 :102, ci.yml :469 :531 :731-733,
run-matrix.sh:263, repository-hygiene.test.ts:882, test-lock-observability.test.ts:1169, reachability-producers.ts:198,
the record. test-reachability.test.ts:611-618 reserves 60, 61 and 62 and names the three lanes.
Once #207 (60) and X5 (61) land: the reserved entry for a shard that now exists makes "numbered 1..N without a gap" fail
(the expected list filters 60 out, the actual list has it). That is the intended fail-loud behaviour, but it is not a text
conflict: whichever of the two lands second must delete its entry from RESERVED_POSTGRES_SHARDS. Tell #207 and X5.

=====================================================================
Other new harm looked for — none found
=====================================================================
- Legitimate line edits refused: no. The guard's company is always resolvable for a host or line write (both types must be
  company-owned, LineStockStorage.entity refuses otherwise; creates must carry legalEntityId). The new throw at guard.ts:275
  is unreachable on those paths. Line fill (:1508) and template lines (:2067, :2161) pass the company.
- Legitimate Takes refused: only in one case, see note 1.
- Row-lock deadlocks: no new lock and no new order. The guard's two locking reads are the same statements with one more
  predicate (they now lock fewer rows). The fallback readRecordCompany locks the written row itself, which the main path
  already locked before the guard. Take still locks the record first.
- Release replay: unchanged. The receipt lookup still precedes the stored lookup and returns the recorded company.
- Isolation assertion (guard.ts:252-258): generic writes begin with a plain BEGIN (withIdempotentRecordWrite ->
  withTrustedRequestTransaction), so it passes on a read-committed pool. On a pool whose default is repeatable read it
  refuses every generic write in a tenant that has a binding, not only line writes, because it sits above the loop. No
  production pool sets that default; the tests that do (write-fence) declare no line stock.

=====================================================================
Notes (not blocking)
=====================================================================
1. line-stock-draft.ts:601-604 — if a record ID is live in two companies, the person may prepare in both, and the request
   carries no served address, Take refuses "Unavailable". Fail-closed and the same as the interpreter's unpinned writes, but
   C5 never exercises it (the test archives B's record at :633).
2. No control mutates the company predicate on the guard's host lock (guard.ts:301) or on the draft's host lock, stale,
   waiting, taken and count queries. C5 (b) would turn red for the draft's waiting query; the others are unproven.
3. lsk-p2-guard-line-company depends on physical row order (test :565-573 rewrites A's row so B's comes first). It was killed
   on CI, but a plan change could make the mutated code pass.
4. The control patterns include the generic "Expected values"; loose, as the review said of C17.
5. guard.ts:254-258 costs one extra round trip on every generic write in a tenant with a binding; moving it below the
   `if (!reopen && !lineWrite) continue` confines both the cost and the repeatable-read refusal to the writes it protects.
6. Still open from the review: whether a generic create or import can set the slip's state field directly was not tested
   in this round; C1's fixed 2 s sleep, the guard's row-lock race (claim 4) and C27 remain unproven; N2 is recorded as owed.
