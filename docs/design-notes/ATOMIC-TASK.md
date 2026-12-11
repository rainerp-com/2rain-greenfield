# ATOMIC-TASK — a Task whose steps commit together or not at all

Design only (no product code, no migration). Written 2026-12-11 on `origin/main` `c42d0f10` (#272, TRAIN-3 merged;
migration top `0140`, surface reader top 106 `WORK_LOG_SURFACE_READER`). Packet record:
`docs/execution/packets/ATOMIC-TASK-DESIGN.md`. Owner decision (2026-12-11): build a **generic building block** in the
composition runtime — a multi-step Task whose steps commit together or not at all; declarable in a module definition and
offered in Customize like the other blocks; it must unblock PARTS-FROM-STOCK-S2 (STOP (d), finding 4) and INV-BINS-1
(fix-lane STOP on finding 5). Read: both branches' records and reviews (`origin/packet/PARTS-FROM-STOCK-S2` `b51d95ba`,
`origin/packet/INV-BINS-1` `d618b7cc`), `docs/design-notes/LINKED-STEP.md`, `docs/design-notes/PARTS-FROM-STOCK.md`
§4.4/§5, ADR-0026, the kernel note, plan §7.3 and §9.2.4.

Abbreviations: `K` = `packages/postgres-provider/src/inventory-posting-service.ts`, `S` = `.../stock-serializer.ts`,
`I` = `.../module-runtime-interpreter.ts`, `RC` = `.../request-context.ts`, `DS` = `.../document-stock-executor.ts`,
`G` = `packages/runtime/src/semantic-operation-gateway.ts`, `W` = `apps/web/src/surface-composition.ts`.

## 0. In plain language

Today a Task with several steps (Put away: make a transfer, fill it in, add a line, post it) runs each step as its own
save. If step 4 is refused, steps 1-3 stay: a draft transfer nobody wanted, which anyone can post later. Taking parts
for a repair is the same shape: the parts leave stock in one save, and the repair order's "Parts used" is a second save
that can still be refused — the parts are gone and the order still says Open.

The new block is **"Do together"**: the owner lists the steps of a Task, and the business promises that **either every
step happens or none does**. The person confirms once. If any step is refused — someone changed the record, the person
is not allowed one of the steps, there is not enough stock — nothing is saved at all, and the page says in one sentence
which step stopped it and that nothing was changed. Pressing Retry never takes stock twice.

## 1. The problem, with the two real cases

**1.1 PARTS-FROM-STOCK-S2 (repair parts).** A take move (`take: {when: 'move'}`, e.g. **Parts used**) needs three writes:
the slip is drafted (`lineStockDraft`, its own transaction, `line-stock-draft.ts:579-580`), the slip is confirmed and
posted by the kernel (`DS:331-413` → `postDocumentIssue` → `K#post`, its own connection and `BEGIN`, `K:1418-1421`), and
the host moves (interpreter, inside the trust service's transaction, `I:1899`). The S2 guard
(`requireNothingWaiting`, branch `line-stock-guard.ts:245-348`) makes the move refuse until stock is settled, so a move
never commits without its stock. The reverse is open: **the stock commits, then the move can be refused for good**, and
there is no put back (design slice 2, not built). The four facts that refuse the move after the take committed:

| fact | example | today |
|---|---|---|
| stale revision | a colleague moved or edited RP-4 between the review and the click | van −2, RP-4 still Open |
| guard refusal | an approval or another block's guard refuses the move (`lineStock.approval`, a waiting slip) | van −2, RP-4 still Open |
| permission of the move's own operation | the mechanic may take stock but not do **Parts used** | van −2, RP-4 still Open, forever for this person |
| record not found | RP-4 archived, or read in another company (`MODULE_RECORD_NOT_FOUND`) | van −2 against a record nobody can move |

The review's finding 4 and the orchestrator's ruling (amendment 9 stands: "the stock take and the move commit together
or not at all, in one transaction") stopped the lane at STOP (d): the kernel owns its transaction and its observed
write set refuses a host write (`K:2141`, `assertObservedWriteSetIsDerived`).

**1.2 INV-BINS-1 (put away).** The item-page Task `item_put_away` has four steps (branch
`item-stock-workspace.ts:520-618`): `inventory_transaction_create` (draft), `_update` (names itself as source),
`_line_create`, `inventory_transaction_post` (kernel). The web runner runs them one by one, each its own request
(`W:3635-3790`), and on any refusal says "Earlier steps may have committed" (`W:3890`). A refused line leaves a lineless
header; a refused Post leaves a postable draft; a new session mints new keys and another draft. The ruling's fix (cancel
the draft in a final step) is not expressible: there is no transfer cancel path, and the runner runs no step after a
refusal (fix-lane STOP, `d618b7cc`). The reviewer's example: three refused attempts at 100 with 4.25 on hand leave three
drafts; after the next receipt anyone posting them moves 300.

**1.3 The common shape.** Several operations, each already correct on its own, whose *combination* must be one business
command. Plan §7.3 already states the rule: "One accepted business command commits, in one transaction … Failure rolls
back the whole unit"; plan §5.12's primitive floor lists "compound atomic effect". The runtime lacks only the block.

## 2. What exists, and the one obstacle

- **Each executor owns its transaction.** Interpreter writes go through
  `trust.executeIdempotentAcceptedMutation(context, actor, …, async (client) => …)` (`I:1899`); capability executors use
  `withTrustedRequestTransaction` (`RC:43-66`; `DS:122`, `DS:208`; `inventory-posting-capability-executor.ts:256`);
  `withIdempotentTransaction` retries once on `40P01` (`RC:71-89`).
- **The kernel owns the top-level transaction, by ADR-0026** ("The adapter owns one top-level PostgreSQL transaction",
  ADR-0026 l.100; `K:1009-1012`). `#post` takes a pooled connection and `BEGIN`s (`K:1418-1421`), sets `lock_timeout`
  (15 s, `K:282`), asserts the runtime login, sets trusted identity (staff account and session locks, `K:1440`), takes
  the stock identity advisory locks (`K:1441`), then the request-key lock (`K:1442`), and `COMMIT`s itself
  (`K:1595`, `K:1713` on replay paths, `K:2256`).
- **Why the kernel cannot simply be called inside someone else's transaction** (answer to the packet's question: *no,
  not today*):
  1. It has no client parameter: it would take a **second connection** — not atomic, and it breaks the rule that one
     request never holds two connections from one pool (`RC:51-53`).
  2. **Savepoint placement.** `acquireStockIdentityLocks` must run before any caller savepoint, because PostgreSQL
     releases locks taken after a savepoint when the caller rolls back to it (`S:85-89`); its own `SAVEPOINT` probe
     only proves a transaction is open (`S:91-94`), not that no outer savepoint exists.
  3. **Lock order.** The canonical order is identity locks → stock advisory locks ascending → request key → row locks
     (kernel note row 2; ADR-0026/0027). An outer transaction that already holds a host row lock (the line-stock guard
     locks the host `FOR UPDATE`) and then takes stock locks inverts it.
  4. The observed write set is a delta against a baseline taken at the kernel's `BEGIN` (`K:1426`); that is already
     correct per step, but the baseline must move to the step's start, not the transaction's.
- **One-transaction multi-operation already exists once: LINKED-STEP.** A move and its linked Hand over run in A's
  transaction (`I:2418-2440`, `runLinkedSteps`), with the person's one reviewed grant carrying Y's command, the issuer
  login attesting it before the transaction, and the engine consuming it inside (LINKED-STEP §3). This design reuses
  that grant pattern; it does not reuse its scope (one move + bounded linked steps), because the steps here are any
  enlistable operations, the kernel included.
- **The document-issue grant** is attested by the issuer login over the slip's reviewed image (`DS:356-397`,
  `platform.inventory_attest_document`, `0099`): a pure `INSERT … ON CONFLICT DO NOTHING` that reads no business row.

## 3. Options and the recommendation

**A. One outer transaction, the kernel enlisted (recommended).** A provider-side Task coordinator opens one transaction
on one connection, takes every lock in the canonical order up front, runs each step through its executor's *enlisted*
entry (same code, no `BEGIN`/`COMMIT`), and commits once. Any refusal rolls back everything. **Per-step savepoints are
not used**: a Task never continues past a refusal, so a savepoint buys nothing, and rolling back to one would release
locks taken after it (`S:85-89`). Existing internal savepoints (the kernel's `inventory_posting_write`, `K:1942-2075`)
stay legal because the stock locks predate them. *For:* the plan's own command contract (§7.3); no half state exists
at any instant, so nothing can read, post against or be confused by it; replay is structural (§7); generic for every
enlistable operation. *Against:* stock locks are held for the whole Task (bounded, §8); the kernel gains an entry
(§4.3, Critical, ADR-0026 amendment).

**B. A kernel "post-and-move" entry.** The kernel writes the host move in its own transaction. *Rejected:* a one-off
(the owner's rule is building blocks); the kernel would learn module lifecycles, guards and permissions the interpreter
already owns; every host table would join the derived writer inventory (ADR-0062), which the observed write set exists to
keep closed; and it does nothing for INV-BINS' four steps.

**C. Saga with compensation.** Each step commits; on refusal, declared compensating steps run. *Rejected as the default:*
the half state is real and visible between commit and compensation (another posting can consume the taken stock; the
draft can be posted); the compensation can itself be refused (a closed period refuses the put back, negative stock refuses
a reverse transfer); it needs a durable recovery runner surviving restarts (the agent's runs do not, AI-COVERAGE §B); and
the compensations both cases need (put back, transfer cancel) do not exist. **Kept only as a narrow, declared exception**
for a step that cannot enlist because it must commit on its own (an external or separate-login effect): the declaration
shape exists from S1 (`commitsAlone` + `compensate`, §5), the compiler refuses it until a later slice builds and proves
its runner (§13 Q3). No first-party Task needs it.

**Recommendation: A.** Both stopped packets become ordinary adopters: PARTS-FROM-STOCK's take move becomes a Task
[draft the slip → confirm and post it → move the host]; INV-BINS' put-away becomes the same four steps marked
`together`. INV-BINS' ruling (a)-(c) is superseded: no draft can be left behind, so no cancel step is needed.

## 4. The runtime

### 4.1 The coordinator

`packages/postgres-provider/src/atomic-task.ts` (new): `runTaskTogether(plan, enlistments)`, reached through one new
gateway method `G.invokeTask(view, taskRequest, invocation)`. The web runner (`W:3600-3790`) and the agent call
`invokeTask` **once** for a `together` Task instead of looping `invoke` per step. Sequence:

1. **Before the transaction** (no connection held): parse the request; verify the reviewed Task grant (§6.3); evaluate
   every step's permission (§6.1); derive the **stock identity set** of every kernel step from the reviewed plan (§8);
   derive each step's request key and grant id from the Task key (§7).
2. `BEGIN` (read committed — the line-stock guard requires it), `lock_timeout` = the kernel's 15 s, a statement deadline.
3. Runtime login assertion and trusted identity (staff account and session locks) — once, as `K:1434-1440` does.
4. `acquireStockIdentityLocks(client, union of all identities)` — ascending, **before any savepoint and any row lock**;
   the coordinator records the held set in the enlistment.
5. Task request-key advisory lock; Task receipt lookup. A found receipt with the same digest **replays** and returns;
   another digest refuses `TASK_KEY_REUSED`. (Steps never run on a replay.)
6. Each step in plan order: its executor's enlisted entry on the same client. Per-row steps run once per reviewed row.
7. Task receipt insert (the Task's trust documents: one accepted change naming every step's receipt); `COMMIT`.
8. On any error or non-success outcome: `ROLLBACK`; on `40P01` or `55P03` (lock timeout) retry steps 2-8 **once**
   (safe: nothing committed); otherwise translate to the refusal sentence (§9) and record a non-accepted attempt in a
   separate short transaction (who, Task, step, reason), as the workflow gateway does for refusals.

### 4.2 Enlisted entries (one per executor, same body)

Each executor that a `together` Task may call gains `executeEnlisted(enlistment, request)`: the body of today's
`execute` on `enlistment.client`, minus `BEGIN`/`COMMIT`/`ROLLBACK`. An `Enlistment` is a provider-private branded object
(constructible only in `atomic-task.ts`, like `TrustedRequestContext`) holding the client, the Task key, the held stock
identity keys and the pinned policy version. Inside an enlisted step:

- a **stored step receipt refuses** (`TASK_STEP_ALREADY_COMMITTED`) instead of replaying: step receipts commit only with
  the Task receipt, so a found one means the key was used outside this Task;
- the trust service's `executeIdempotentAcceptedMutation` gains `…On(client, …)`
  (`packages/postgres-provider/src/trust/postgres-trust-service.ts:193`; Critical by content): same receipt, change document, outbox and audit rows, no transaction control;
- an executor that cannot enlist (separate login or pool, external effect, `withIdempotentTransaction`'s own retry)
  simply has no entry, and the compiler refuses it in a `together` Task (§5.2).

S1 enlists: the interpreter (record moves, and its linked steps, which already run in the caller's transaction),
`lineStockDraft`, and the document-stock issue (kernel). S2 adds interpreter create/update and the transfer post
executor (`inventory-posting-capability-executor.ts`).

### 4.3 The kernel change — the minimal safe one (Critical, ADR-0026 amendment)

Split `#post` into `#postOwned` (today's connect/`BEGIN`/…/`COMMIT`, unchanged for every existing caller) and
`#postBody(client, mode)`. A new public `postEnlisted(enlistment, …)` calls `#postBody` with mode `enlisted`. In
`enlisted` mode, and only there:

1. **No transaction control.** No `BEGIN`, `COMMIT` or `ROLLBACK`; the two early `COMMIT` replay paths (`K:1595`,
   `K:1713`) refuse `TASK_STEP_ALREADY_COMMITTED` instead; errors are translated and rethrown, and results that today
   come back as `stale()` after rollback (`K:2262-2275`) are thrown so the coordinator rolls back.
2. **Stock locks are asserted, not taken.** `acquireStockIdentityLocks` is replaced by `assertStockIdentitiesHeld`:
   every identity of this posting must be in `enlistment.heldIdentities` **and** observed granted to this backend in
   `pg_locks` (`locktype='advisory'`, `classid` = NSST, `objid` = key, `pid = pg_backend_pid()`, `granted`) — the gate
   observes the fact it asserts. An identity not pre-locked refuses `TASK_STOCK_NOT_PLANNED` ("the record changed;
   check and confirm again"); it never takes a late lock.
3. **Identity is asserted, not set**: trusted identity and runtime login are read back and compared with the enlistment
   context (the coordinator set them at step 3).
4. **Baseline per step.** `moduleWriteCounters` is snapshotted at the step's entry (it is already a delta, `K:8575-8620`),
   so earlier steps' writes (the drafted slip rows) are not attributed to this posting; every later check — read-back,
   observed write set, executed-verifier equality, balance reconcile — runs unchanged before the step returns.
5. The receipt, trust rows and the document-grant consumption are written as today, on the same client.

Nothing else in the kernel changes: the request-key lock, period lock, negative-stock check, forward/backdate, the
seven-key order and every verifier run exactly as in an owned posting. **ADR-0026 amendment** (one paragraph): "The
adapter owns the top-level transaction, or is enlisted by the Task coordinator, which takes the identity and stock locks
under the same order before any savepoint or row lock; an enlisted posting asserts those locks held and never commits."
The kernel note gains one row.

### 4.4 The issue grant inside a Task (PARTS)

The slip does not exist before the transaction, so its image cannot be attested in advance. Inside the Task, after the
draft step, the coordinator computes the slip image, **compares its (line, item, location, quantity) set with the
reviewed take set in the verified Task grant** (a difference is `stale`), and only then calls
`platform.inventory_attest_document` on the issuer pool with grant id `uuidV5(taskGrantId, K ‖ stepId)`. The attest is a
pure insert that reads no business row (`0099`), so it does not need to see the uncommitted slip; the enlisted kernel
then matches and consumes it in the Task. A rolled-back Task leaves that grant row unconsumed and inert (it matches only
that exact image, under that derived key), exactly as a refused LINKED-STEP leaves its booking grant (LINKED-STEP §3.8).

## 5. The declaration

### 5.1 Shape (module definition and canonical model)

A surface action (Task) gains one optional key:

```ts
interface SurfaceAction {
  // … existing: actionId, label, inputs, steps, rows, presentation …
  commit?: 'together' | 'eachStep';          // absent = 'eachStep' (today's behaviour)
}
interface SurfaceActionStep {
  // … existing: stepId, operation, bindings, each …
  commitsAlone?: { compensate: { operation: OperationRef; bindings: Binding[] } }; // refused until a later slice
}
```

`inventory/item-stock-workspace.ts` declares `commit: 'together'` on `item_put_away`. PARTS-FROM-STOCK's take move is
emitted by `declareLineStock` as a `together` Task on the host's move action: `[line_stock_take (draft), slip confirm,
the move]`; the bare move stays guarded by `requireNothingWaiting` as the backstop.

### 5.2 Compiler checks (`packages/canonical-model/src/surface-composition.ts`, refusal reasons `task.*`)

1. Every step's operation has an enlisted executor (registry in the provider's capability table); else
   `task.stepNotEnlistable` naming the step ("Hosted card payment cannot run together with other steps").
2. At most one confirmation per Task: a `together` Task with any `humanRequired` step compiles a Task-level
   `humanRequired` and a reviewed Task grant; per-step ordinary grants are not issued (`task.confirmation`).
3. Bounded: ≤ 8 fixed steps and ≤ 50 rows for per-row steps (`task.bound`), so the stock lock hold is bounded (§8).
4. Every kernel step's stock identities are derivable from the reviewed plan — bindings from `selected`, `record`,
   `input`, release literals, or the line-stock binding's host lines — never only from a value an earlier step
   *generates* (`task.stockIdentityUnplanned`). (Put-away: from `selected` location, item, bin; PARTS: host lines.)
5. No step's operation is a workflow start, an import, or another Task (`task.nested`); `commitsAlone` refuses
   (`task.compensationNotSupported`) until its slice.
6. A `together` Task on a surface whose release has no Task coordinator capability fact refuses at activation (below).

### 5.3 Coverage decision

- **Compiler support cell:** `compoundAtomicEffect` (plan §5.12) moves from reserved to supported for `together` Tasks over
  enlistable steps; `commitsAlone` stays reserved.
- **AI-COVERAGE:** a `together` Task is one plannable entry in the business map (§10), so the reachability test
  (`test/unit/ai-coverage-reachability.test.ts`) gains a row per Task, not per step.
- **Drafter:** the Customize patch (S3) is drafted in S3; until then it is a dated exception in AI-COVERAGE §6.

## 6. Permission model

1. **Every step under its own operation's policy, before anything commits.** At review and again at confirm (before
   `BEGIN`), the gateway runs, for each step, the same `authorizeRequired(definition.permissionId, …)` it runs in
   `invoke` (`G:1751`), in the record's stored company. Any `DENY` → no confirm button, the sentence names the step
   (§9). Inside the transaction each enlisted step re-runs its own record-scoped authorization exactly as standalone;
   every decision must carry the policy version pinned at confirm (`lockedPolicyVersion`, `I:1915`), else `stale`.
   Because nothing commits before the last step passes, a late `DENY` rolls back everything.
2. **No inherited authority.** A Task has no permission of its own that substitutes for a step: it may run iff every step
   may. Permission to take stock does not authorize **Parts used**, and the reverse. The boundary permission
   (`OPERATION_BOUNDARY_PERMISSION_ID`) is evaluated once for the Task.
3. **One confirmation.** A `together` Task with a `humanRequired` step issues one reviewed Task grant (HMAC, `issueConfirmationGrant` `G:801`, verified `G:878`)
   binding tenant, environment, principal, release, Task action, record, expected revision and the digest of the whole
   reviewed plan (each step's operation and input, the take set, the put-away line). Step grants derive from it
   (`uuidV5`, as `linked-step-runner.ts:linkedStepKeys`). Channel `WORKFLOW` and `IMPORT` get no reviewed grant and are
   refused for such Tasks, as for LINKED-STEP.

## 7. Idempotency and retry

- **One Task key `K`**, minted by the page at the first confirmation and reused by Retry; step keys
  `uuidV5(K, stepId ‖ rowId)`; step grant ids `uuidV5(taskGrantId, K ‖ stepId)`.
- **Replay, never double-take.** Step receipts and the Task receipt commit in the same transaction, so after any attempt
  either all exist or none do. A retry with `K` takes the locks, finds the Task receipt and returns it (same digest), or
  finds nothing and runs fresh — there is no state in which the take committed and the Task did not.
- **A crash** before `COMMIT` leaves nothing; after `COMMIT` the retry replays. The web runner's "Earlier steps may have
  committed" (`W:3890`) is never shown for a `together` Task.
- **A new session** (new `K`) after a committed Task is a new request: PARTS refuses on the host's moved revision; a
  second put-away is a real second move, reviewed and confirmed again.
- **Task receipt storage:** the existing semantic receipt keyed by (tenant, environment, Task action id, `K`) if its
  schema admits a non-operation action id; otherwise one insert-only platform table `platform.task_runs` (S1 decides on
  reading the trust tables; a migration is provisional).

## 8. Locking order and deadlock behaviour

**Order inside a Task** (extends ADR-0026/0027, never reorders it): identity (staff account, session) → **all stock
identity advisory locks, ascending** → Task request key → each step's request key (as the step runs) → row locks in step
order (host `FOR UPDATE`, then rows the steps create). No stock lock is taken after step 4 of §4.1 (§4.3 item 2).

- **Task vs Task, Task vs a standalone posting:** both take stock locks first, ascending; no cycle on stock. A standalone
  posting never takes a Task key.
- **Task vs line edits and reopen (PARTS):** they lock the host (`FOR SHARE`/`FOR UPDATE`) and take no stock lock, so no
  cycle; they wait for the Task or the Task waits for them.
- **Identity drift.** Identities are derived from the reviewed plan before `BEGIN`. After the host is locked the take
  re-derives them from the lines; lines can change without advancing the header revision (kernel note row 7), so a
  line edited after the review yields a different take set → `stale`, rolled back. The plan-time read is a proposal; the
  locked read is the authority.
- **A row-row deadlock** PostgreSQL detects (`40P01`, an unforeseen path through relation targets) aborts the whole
  transaction; the coordinator retries once, then says "Something changed while you confirmed; try again." Lock timeout
  (15 s) behaves the same. No half state is possible either way.
- **Hold time.** Stock locks are held for the Task's duration; bounded by `task.bound` and the statement deadline. S1
  measures a PARTS Task (≈ the kernel's own posting time plus two interpreter writes) and records it.

## 9. What the person sees on refusal

One sentence: **what was not done, why, and that nothing was changed.** The step's own refusal code is mapped by the
existing catalog (`apps/web/src/message-catalog.ts`); the Task adds only the frame.

| case | sentence |
|---|---|
| stale revision (any step) | "Parts used was not done: RP-4 changed since you opened it. Nothing was taken from stock. Check and confirm again." |
| guard refusal | "Parts used was not done: {the guard's sentence}. Nothing was taken from stock." |
| permission (seen at review) | no confirm button: "You can't do Parts used on Repair orders, so the parts can't be taken here." |
| permission (changed at confirm) | "Parts used was not done: you are no longer allowed to do Parts used. Nothing was taken from stock." |
| record not found | "Parts used was not done: RP-4 can't be found. Nothing was taken from stock." |
| stock short (put-away) | "Put away was not done: only 4.25 are at CAL-WH. Nothing was moved and no transfer was kept." |
| closed period | "Put away was not done: that day is closed for stock. Nothing was moved." |
| deadlock / timeout after one retry | "Something changed while you confirmed; try again. Nothing was changed." |

The inputs stay on the page; Retry reuses `K` (§7). The non-accepted attempt is on the record's history: "Sam tried
Parts used; not done: RP-4 had changed."

## 10. The AI agent's view

- The business map lists a `together` Task as **one** plannable operation (`task:<actionId>`) with its steps shown as
  its effects (stock out of the van, RP-4 → Parts used), using the same review the page shows.
- `erp_plan` returns that review and its cardinality; one confirmation card; `erp_execute` calls `invokeTask` with one
  `K`; `erp_verify` reads the Task receipt. A refused Task is one refusal with the §9 sentence — the agent has nothing to
  clean up and no partial state to reason about.
- The agent cannot break a `together` Task into its steps to get a half state: each step stays callable alone under its
  own rules, and the take move alone is still refused by the line-stock guard until stock is settled.
- The agent's plan cap (12 steps) counts a Task as one step.

## 11. Migration and reader rungs

- **Reader rung (surface).** `commit: 'together'` changes what a reader must do with existing keys; an older reader
  that ignored it would run the steps one by one — the exact harm. So the key raises the surface reader floor to a new
  `ATOMIC_TASK_SURFACE_READER` (provisionally 107; the orchestrator assigns at merge). An older reader refuses the
  release; a Task without the key keeps today's floor. No operation-reader rung: steps are unchanged operations.
- **Capability fact.** The release declares the Task coordinator capability version; activation refuses a `together`
  Task without it (§5.2 item 6), as the posting capability version is checked today.
- **Migration.** At most one platform table (`task_runs`) with RLS and runtime grants, if the semantic receipt cannot be
  reused (§7). Critical (`db/migrations/**`). Pre-tenant (ADR-0066): no transition element.
- **Lineage.** `item_put_away` gains a key; the lineage planner admits it as a rung-raising change; PARTS emits a new
  action shape under the strict `lineStock/v1` key (S2's binding is not yet on `main`).

## 12. Slices

Each slice is one vertical, merged on CI green; S1 and S2 enter the posting kernel and so run one after the other
(AGENTS.md §3). Controls are named by the harm they guard and must each be run red and restored.

**S1 — runtime + PARTS-FROM-STOCK-S2 adoption** (Critical: `K`; the trust service by content; migration if any). Coordinator,
enlistments (interpreter, `lineStockDraft`, document-stock issue), kernel `postEnlisted`, ADR-0026 amendment, kernel note
row, compiler checks 1-6, surface rung, PARTS S2 rebased onto it with the take move emitted as a `together` Task.
Acceptance (PostgreSQL, real database): (a) RP-4 Parts used with 2 hoses → van −2, RP-4 Parts used, one slip Taken;
(b) each of the four facts (stale revision, guard refusal, move permission revoked between review and confirm, record
archived) → van unchanged, no slip row, no movement, no grant consumed, RP-4 Open, one non-accepted attempt; (c) Retry
with the same `K` after success replays: one movement set, one receipt; (d) Retry after a refusal runs fresh once the
cause is fixed; (e) a forced `40P01` → nothing committed, one retry; (f) a line edited after review → `stale`.
Expected-red controls: `atomic-take-commits-alone` (the coordinator commits after the kernel step → (b) sees van −2);
`atomic-late-stock-lock` (enlisted kernel takes a lock instead of asserting → `TASK_STOCK_NOT_PLANNED` test greens
wrongly); `atomic-step-receipt-replays` (enlisted replay path commits → double take on retry); `atomic-permission-only-
first-step` (pre-BEGIN check skips the move → (b-permission) reaches the kernel); `atomic-baseline-at-begin` (write-set
baseline at `BEGIN` → the drafted slip rows refuse the posting); `atomic-savepoint-before-locks` (coordinator opens a
savepoint before stock locks → serializer contract test reds); `atomic-reader-ignores-together` (older reader admits the
release). Test it yourself: build RP-4, press Parts used, revoke Parts used from the role in another tab, confirm →
sentence, stock unchanged.

**S2 — INV-BINS-1 adoption.** Enlist interpreter create/update and the transfer post; mark `item_put_away`
`together`; INV-BINS' ruling (a)-(c) withdrawn. Acceptance: (a) put away 2 → CAL-WH −2, CAL-A1 +2, one posted transfer;
(b) quantity 100 with 4.25 on hand → no transfer row of any state, no line, no movement; (c) quantity 0 / 19 decimals
(line refused) → no header; (d) three refused attempts → zero drafts; (e) Retry after success replays.
Controls: `atomic-putaway-draft-survives` (create step commits alone → (b) finds a draft);
`atomic-putaway-lineless-header` ((c) finds a header); `atomic-putaway-retry-double-moves` (new key on Retry → (e) moves 4).

**S3 — Customize offer.** Patch kind `addTask` ("Do these together"): record type, button label, ordered steps from the
record's existing operations, input bindings; Customize-made Tasks are `together` unless a step cannot enlist (the review
says which, in plain words). Approval preview: "Pressing {label} does {step 1}, {step 2} and {step 3} together; if any
cannot be done, none is done." Drafter support, AI-COVERAGE row, rental-customize-discovery step under its 90 s limit.
Controls: `atomic-customize-each-step` (apply omits `commit` → the compiled Task runs step by step; the acceptance test
reds on a refused last step leaving a record); `atomic-customize-unenlistable-admitted` (compiler check 1 skipped).

## 13. Open questions for the owner (plain words)

- **Q1. Should every new multi-step Task made in Customize be "do together" by default?** Recommendation: yes; a Task
  that must save step by step is rare, and the owner can say so per Task.
- **Q2. While a "do together" Task runs, other people posting stock for the same items and places wait for it** (a
  fraction of a second normally, at most 15 s before it gives up). Acceptable? Recommendation: yes, with the step limit.
- **Q3. Steps that can never run together** (taking a card payment, sending an email) **— should we later allow them
  with an "undo step" the owner declares** (e.g. refund the card if the order cannot be saved)? Recommendation: not now;
  the shape is reserved and refused, and no current Task needs it.
- One orchestrator item, not the owner's: accept the ADR-0026 amendment (§4.3) with S1.

## 14. For the design read (where this could be wrong)

1. `assertStockIdentitiesHeld` via `pg_locks` — confirm the runtime role may read its own backend's advisory locks.
2. The mid-transaction issue attest (§4.4) uses a second pool (issuer login) while the Task holds a runtime connection;
   confirm the issuer pool cannot be exhausted by the runtime pool's waiters (distinct pools, distinct logins).
3. The trust service's `…On(client)` variant: confirm its receipt lookup and generation fence behave per step, and the
   Task receipt is the one the gateway replays (`packages/postgres-provider/src/trust/postgres-trust-service.ts:193`).
4. Deferred constraint triggers fire at the Task's `COMMIT`, after every step's write-set observation — the same unclosed
   vector the kernel documents (`K:8635-8660`), now across steps; no module-plane deferred writer exists today.
5. LINKED-STEP inside a `together` Task: its booking engine locks ownership trees after the Task's stock locks; confirm
   no booking path takes a stock lock (none found).
