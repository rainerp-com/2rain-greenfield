VERDICT: MERGE. P1-P6 and C1-C4 are fixed as declared; no new deadlock, lock-order inversion or blocking refusal found. Six non-blocking notes below (N1-N3 worth recording as owed).

Confirming read-only review of X5-DOCGEN-1 fix round 1, origin/packet/X5-DOCGEN-1 tip 2c0c23368 (code 8ff1a449c), against base 8476cf1b5.
Nothing was run: no pnpm, no tests, no checkout. CI 47719962768 and controls 47719965041 are taken from the packet record, not re-run.
Read from git archives: tip in /tmp/claude-1000/mythos-work/x5-confirm, base in /tmp/claude-1000/mythos-work/x5-base (diffed with diff -ru;
`git diff <a> <b>` was blocked by the sandbox). Paths below are repo-relative on the tip.
Read in full: docgen-capability-executor.ts, the whole fix diff under packages/, the test and evidence diffs, the shard wiring diffs.
Read in part: module-runtime-interpreter.ts (create path :1713-2578, line insert, relation checks, formula paths, aggregates),
trust/postgres-trust-service.ts :193-296, request-context.ts, record-writer-transaction.ts, current-policy.ts :120-270,
semantic-operation-gateway.ts :1395-1657, quantity-mutation.ts, runtime/src/formula-validation.ts :113-215,
workflow-gateway.ts (constructor, :225-246, :350-362), canonical-model/document-generation.ts :60-400.
NOT read: docgen-customize.test.ts beyond its fix-round assertions, render.ts beyond the hunk, the expected-red runner
(only check-expected-red.sh's header), apps/web.

=====================================================================================================================
ITEM BY ITEM
=====================================================================================================================

P1 / P4  FIXED.
  - The key is pg_advisory_xact_lock, taken on the create's own client: executor :408-412, passed as `serialize`, which the
    interpreter hands to the trust service in the `lockAfterFence` slot (interpreter :2402; trust service :267).
  - Order inside the one create transaction (trust service :216-274): request-key advisory lock -> receipt lookup (a hit
    replays and returns; serialize never runs) -> write fence (pointer FOR SHARE) -> generation key -> revision compare
    (executor :414-421) -> "already raised" read (:423-434) -> the create. Both reads are under the key, in the create's
    transaction, so the key ends exactly at commit or rollback (P4: no session to lose, no unlock that can throw).
  - Writes begin with plain BEGIN (request-context.ts :242-246), so the reads after the lock wait see the other press's commit
    under READ COMMITTED. No setting in the repo changes the default; the P1 test would be red otherwise.
  - Every pool.connect a press reaches, in order, each released before the next:
      1. executor.prepareAuthorization :176 (stored company)            own transaction, released
      2. gateway policy decisions (gateway :1576-1606)                   one short transaction each
      3. executor read of source and lines :263-328                      released before the create starts
      4. interpreter pre-reads (validation reads, actor issue)           before the write transaction
      5. the create transaction (withIdempotentRecordWrite)              ONE connection; key, reads and inserts on it
      6. the source read-back :453                                       after commit
    The gateway holds no connection across execute. The IMPORT channel cannot reach this executor (gateway :1443-1455, it
    does not join the record writer), so no held writer connection either. A workflow step cannot reach it: the workflow's
    operation gateway is built with no capability executors (workflow-gateway.ts :353-357). No press holds one pooled
    connection while waiting for another in the production wiring. See N3 for two inherited interpreter sites that would,
    if they became reachable.
P2  FIXED. Line links travel in RaisedCreateLines.rows[].relations (executor :358-374) into the line create's input
  (interpreter :2129-2141; the parent link is spread last, so a mapped link can never replace it). Each line goes through
  parseMutationInput for the line's create operation and insertRecord -> requireRelationTarget (:5712-5735, :5904-5958):
  unknown relation refused, company fence where the foreign key carries the company, archived target refused where the link
  is `restrict`, target row read FOR SHARE. That is exactly what a person's line create gets. There is no per-target read
  grant on that path for a person either (the gateway does not authorize relation targets), so none is skipped. See N2.
P3  FIXED. canonical-model/document-generation.ts :121-129: quantity into quantity only with the same baseUnit; quantity
  into a decimal is still refused earlier as "different kinds" (:107).
P5  FIXED for the declared case. Same key -> same create binding (target create operation + press key) -> receipt hit ->
  replay before the "already raised" read. Two attempts with one key are serialized by the request-key lock, and the record
  ID is derived from the key, so a retry cannot create twice. See N1 for the limit.
P6  FIXED. amountProblem (:167-191) reads the amount's declared currency from the record type's reportSource.amounts, which
  is where Customize puts it (customization/src/apply/field-definition.ts :252-268): fixed codes must be equal; an amount
  never goes to or from a plain decimal; a stored-currency amount needs its currency field copied in the same button
  (`copied` covers header and line maps, so a line amount whose currency is on the header is satisfied by the header map).
C1  The test presses 16 at once (8 on one inspection, 8 on eight others) through world.invoke, which calls the gateway
  directly with no queue, on the composed runtime's pool of 6 (composed-application-runtime.ts :375). It exceeds the pool
  and has a 120 s freeze guard. Control docgen1-lock-dropped turns the lock into a plain SELECT; several presses then
  create, and the named assertion fails.
C2  101 lines; control lowers LIMIT to the cap, so the cut is silent and the named refusal is missing.
C3  Header link, line link, quantity, amount with currency, eachPress, each with its own control. The fixture's links are
  optional, so the link-dropped mutants fail at the declared assertion, not at "required relation missing".
C4  Control swaps the operation's permission to createGrant (in scope, apply/document-generation.ts :75; the original
  string occurs once, :123). The harness matches each kill's `expected` against the failing test's output
  (scripts/check-expected-red.sh), so the green controls run covers "for the declared reason" mechanically.

=====================================================================================================================
NEW HARM LOOKED FOR
=====================================================================================================================

Deadlock / lock order. Every press takes: request-key lock -> pointer FOR SHARE -> generation key -> policy epoch (if any)
  -> row locks (source FOR SHARE through the back link, linked targets FOR SHARE, the new rows). Nothing but a press takes
  the generation key, and a press takes it before any row lock, so no transaction can hold a row lock a press needs while
  waiting for the key. A release swap waits behind presses on the pointer and holds nothing a press needs. Waiters on the
  key hold one connection each and the holder needs no second one, so pile-ups drain. A 40P01 is retried once
  (request-context.ts :71-90) and the retry re-runs the key and both reads.
`serialize` replaces the archive allocation lock in the same slot (interpreter :2402-2413); a raised request is always a
  create (:1704), so nothing is lost.
Refusals of legitimate presses: none new. The revision compare moved from the first read to under the key; the first read
  still refuses a missing source and a wrong state. N1 and N2 are refusals that predate this round.
Shard 61: ci.yml (matrix :529, step :729-731), package.json (`test` chain, `test:postgres` chain, `test:postgres:61`),
  scripts/run-matrix.sh :263, reachability-producers.ts :197, repository-hygiene.test.ts :881, test-lock-observability
  .test.ts :1168-1169, RESERVED_POSTGRES_SHARDS (55 and 60). Compared line by line with shard 59: same places, same
  counts. docgen-raise is alone in the shard at 360 s (budget 480).

=====================================================================================================================
NOTES (not blocking)
=====================================================================================================================

N1. A retry replays only while the source is unchanged. Before the receipt lookup the retry re-runs prepareAuthorization,
    the state gate, the cap (executor :176, :293-299, :329) and rebuilds the input digest from the source's current header
    values (:390). Scenario: the press succeeds, the answer is lost, someone moves the inspection out of the gate state or
    edits a copied header field, the client retries with the same key: it gets "not available in this state" or
    "idempotency key is already bound to different canonical input" for a record that exists. Never a second record.
N2. A rule on the target's LINE type that reads through a link refuses every raised line. insertCreatedLines prepares each
    line with an empty set of authorized rule reads (interpreter :2175), and an unauthorized path is unreadable whether the
    link is filled or empty (:4849-4864); the rule evaluator turns an unreadable operand into a refusal
    (runtime/src/formula-validation.ts :148-159, :199-212), so it fails closed and no rule is skipped. Scenario: Repair
    order lines carry a rule "the Part must be active"; a person adding a line passes, Raise always refuses. The header's
    rules are authorized properly (:1750-1758), and record-template lines have the same limit, so it predates this round;
    now that line links are copied it is more likely to be met.
N3. Two inherited interpreter sites take a second pooled connection inside the write: the aggregate-read authorization
    (interpreter :2695-2747, reached from :2038 and :2200-2210) and the unit-conversion grant (:1310-1357 via
    quantity-mutation.ts :85-93). Both go through PostgresCurrentPolicyGateway.authorize outside
    withRecordCompanyPolicyClient (current-policy.ts :206-259). A press cannot reach either today: the first returns before
    any connection unless the composition states queryPolicyNarrowing 'none' (:2707; only test/helpers/customization-fixture.ts
    does; apps/api/src/composition-root.ts does not, and every PostgresWorkflowGateway is built without its third argument),
    and tenant-built types carry no quantityEntries (no file under packages/customization or apps names them, searched
    case-insensitively). I did not check whether Customize can put a total-reading rule on a tenant type, because the
    first condition already closes that site. If either becomes reachable, P1's scenario A returns: the key holder waits
    in pool.connect while five waiters hold the rest. Worth one line under Owed.
N4. "Once" is per button under the key but per back link in the read (executor :402-407 vs :424-429). Two `once` buttons
    sharing source, target and back link, pressed at the same moment, can each create. Predates this round.
N5. Authoring is stricter than needed in two places: a fixed-currency amount cannot be copied into a stored-currency amount
    (or the reverse), and a line amount with its currency on the line cannot go into one with its currency on the header
    (document-generation.ts :185-190). Conservative, refused in a sentence.
N6. The docgen1-retry-not-replayed control pins the derived record ID, not the receipt-before-refusal order; the P5 test
    itself pins that order, so no gap.

Scratch left behind: /tmp/claude-1000/mythos-work/x5-base, x5-base.tar, x5-confirm.tar. The archive directory already held
unrelated design/, main/, pfs/ and tc/ folders from earlier work; they were ignored.
