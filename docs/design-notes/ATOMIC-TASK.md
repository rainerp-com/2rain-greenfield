# ATOMIC-TASK — a Task whose steps commit together or not at all

**Status: AMENDED (design read folded, §15, 2026-12-11).** Design only (no product code, no migration). Written 2026-12-11 on `origin/main` `c42d0f10` (#272, TRAIN-3 merged;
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

**Amended 2026-12-11 (design read folded, §15).** The read found the first draft's mechanism wrong in five places (items
1, 2, 4, 5, 6). The fold keeps option A and the lock order, and changes how steps join the transaction. Steps no longer
get a hand-written "enlisted entry" per executor. They join one **held Task transaction** through the joining helpers the
record writer already uses: `withRecordWrite`, `withIdempotentRecordWrite`, `withRecordRead` and
`recordWriterPolicyClient` (`packages/postgres-provider/src/record-writer-transaction.ts`). Policy decisions, the trust
service, interpreter writes and query reads all run on the Task's one connection. So they see the rows that earlier steps
created in that transaction (read item 4b).

### 4.1 The coordinator

`packages/postgres-provider/src/atomic-task.ts` (new) holds the transaction. `G.invokeTask(view, taskRequest, invocation)`
(new, gateway) runs the declared steps inside it. Every step goes through the gateway's ordinary `invoke`, so a step gets
the same admission as a standalone call: lifecycle active, closed arguments, precondition receipt, read-back support,
boundary and operation policy, read-back policy and company read scope (`G:1506-1857`). This is shared code, not a
second list (read item 4c). Sequence:

1. **Receipt first (read item 6).** Before any refusal can be worded, the gateway looks up the Task receipt for
   (tenant, environment, Task action, `K`, principal) in a short read. If a receipt has the same digest, the Task
   replays: "Already done", with the stored result. If it has another digest, the Task refuses `TASK_KEY_REUSED`.
   No pre-check runs before this lookup. So "Nothing was changed" is never said about a Task that committed.
2. **Before the transaction (predictions only).** The gateway parses the request. It checks that the request's steps
   are the declared action's steps, in order, with the declared bindings. It verifies the Task grant (§6.3). It reads
   the stock identity set from the reviewed plan that the grant carries (§8). These are predictions. They hide the
   button and fail fast. They decide nothing that the transaction does not decide again (read item 4a).
3. `BEGIN ISOLATION LEVEL READ COMMITTED` (the line-stock guard needs it). Set `lock_timeout` to the kernel's value
   (15 s, an owner setting, §13 C) and set the request deadline.
4. Assert the runtime login, then set the trusted identity once: staff account and session locks.
5. **Stock locks.** If the planned identity set is not empty, `acquireStockIdentityLocks(client, set)`, ascending,
   before any savepoint and any row lock. The coordinator records the held keys in the provider-private registry of
   held Task clients (`stock-serializer.ts`, §4.3 item 2). **An empty set takes no lock and is not an error** (read
   item 2: a Task with no stock step, or a take with nothing outstanding).
6. **Task key.** The Task request-key advisory lock, then the Task receipt lookup again, under the lock. This lookup
   is the authority; step 1 is only a fast path. A receipt with the same digest replays and no step runs. Another
   digest refuses `TASK_KEY_REUSED`.
7. **Steps in declared order.** Each step goes through `invoke` on the held transaction. A step whose result is
   anything other than `succeeded` (an `unsupported` envelope, a refused outcome) is a refusal. The coordinator
   throws, and never continues to the next step (read item 5).
8. **Close.** `SET CONSTRAINTS ALL IMMEDIATE`, so deferred checks fire before the observation (§4.3 item 6). Then
   the cross-step fact-write check (§4.3 item 6). Then the Task receipt: one accepted change whose result names
   every step's receipt, written by the trust service on the same client. Then `COMMIT`.
9. **Every exit (read item 5).**
   - On any error or refusal: `ROLLBACK`.
   - On `40P01` or `55P03`: retry steps 3-9 **once**, with the same `K` and the same step keys. This is safe because
     nothing committed.
   - Then the gateway words the refusal (§9). It records one non-accepted attempt (who, Task, step, reason) in a
     separate short transaction, after the rollback.
   - A lost connection during `COMMIT` cannot tell committed from not committed. It is reported as "We could not
     confirm it was saved. Press Retry." The Retry replays or runs fresh, by step 6. The deadlock sentence is never
     used for it.
   - `finally` runs `RESET ROLE`, `RESET ALL` and `release()` **once, in the coordinator only**. No step resets or
     releases the Task's connection.

### 4.2 How a step joins (no per-executor copy)

- **Held kind `task`.** `record-writer-transaction.ts` gains a held-writer kind `task`, beside the import's `commit`
  and `rehearsal`. Inside it:
  - `withRecordWrite`, `withIdempotentRecordWrite` and `withRecordRead` join the held client. They use their existing
    child savepoint. That savepoint comes after the stock locks, so rolling back to it cannot release them.
  - `recordWriterPolicyClient` hands policy reads the same client. **So every step's permission is decided inside the
    transaction, on the Task's connection, before anything commits.** That includes a step whose record an earlier
    step created (the slip).
- **Stored step receipt refuses.** In a held Task, the trust service's `executeIdempotentAcceptedMutation` throws
  `TASK_STEP_ALREADY_COMMITTED` when it finds a stored receipt, instead of replaying it. Step receipts commit only
  with the Task receipt, so a stored one means its key was used outside this Task.
- **Steps never write a refusal row.** In a held Task, `recordNonAcceptedInvocation` writes nothing. The row would be
  rolled back anyway, and the coordinator writes the one attempt row after the rollback (§4.1 step 9).
- **Executors switch to the joining helpers.** Two executors read through `withTrustedRequestTransaction` directly:
  `lineStockDraft.prepareAuthorization` and `DocumentStockExecutor`'s discovery and review reads. They switch to the
  joining helpers. Outside a Task the helpers open their own transaction, exactly as before, so behaviour there is
  unchanged.
- **An executor that cannot join has no `joinsTask` mark**, and the compiler refuses it in a `together` Task (§5.2
  item 1). That covers a separate login or pool, an external effect, and a retry loop of its own.
- **S1 marks three executors:** the interpreter (moves and their linked steps), `lineStockDraft` and the
  document-stock issue (kernel). S2 marks the transfer post and interpreter create/update.

### 4.3 The kernel change (Critical, ADR-0026 amendment)

`#post` reads `heldTaskClient(pool, context)`. If it gets nothing back, every line runs exactly as today. If a Task
holds a client for this pool and request, the kernel is **enlisted**, and only then:

1. **No transaction control, and every exit handled (read item 5).** These are all of `#post`'s exits:
   - `BEGIN` at `K:1421`: not run.
   - The four `COMMIT`s:
     - `K:1595`, stored receipt.
     - `K:1713`, natural replay.
     - `K:2099`, raced replay after `ROLLBACK TO SAVEPOINT`. Not reachable for a document posting, guarded anyway.
     - `K:2256`, success.

     The three replay commits throw `TASK_STEP_ALREADY_COMMITTED`. The success commit is skipped, and the kernel
     returns its result to the coordinator.
   - `ROLLBACK` at `K:2262`: not run. The coordinator rolls back.
   - The `finally` at `K:2293-2299` (`RESET ROLE`, `RESET ALL`, `release()`): not run. Those would wipe the Task's
     trusted identity and hand back its connection.
   - Every refusal in `#post` is a throw (`stale()`, `unavailable()` and `approvalRequired()` are typed `never` and
     throw `InventoryPostingError`). The `catch` mapping at `K:2266-2290` is unchanged and rethrows. The returned
     refusals the read worried about are the gateway's `unsupported` envelopes, which §4.1 step 7 treats as refusals.
     Control `atomic-refused-outcome-commits`.
2. **Stock locks are asserted, never taken.** `acquireStockIdentityLocks` looks the client up in the registry of held
   Task clients. If the client is registered, the function takes no lock. It asserts that every planned key is in the
   held set **and** is observed granted to this backend in `pg_locks`. A key that fails either check refuses
   `TASK_STOCK_NOT_PLANNED`, and no late lock is ever taken. The `pg_locks` predicate (read item 12):

   ```sql
   locktype = 'advisory'
   AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
   AND classid = 1314083668::oid                           -- NSST
   AND objid = ((key::bigint + 4294967296) % 4294967296)::oid
   AND objsubid = 2
   AND pid = pg_backend_pid()
   AND granted
   ```

   The `objid` conversion maps a signed int4 key onto the unsigned oid. Every role can read `pg_locks`.

   The rule sits in the serializer itself, not in each caller. So it also binds the trust service's
   `serializeBeforeRequestKey` and `fulfillment-lifecycle.ts:204` if those are ever enlisted (read item 12). A test
   covers one negative and one positive key.
3. **Identity is asserted, not set.** The kernel reads back the runtime login and trusted identity and compares them
   with the request context. It does not call `setTrustedIdentity` again.
4. **The baseline is per step.** `moduleWriteCounters` is snapshotted at the kernel's entry, which in an enlisted
   posting is the step's start. So the drafted slip's rows from the earlier step are not attributed to this posting.
   Read-back, the observed write set, executed-verifier equality and balance reconcile all run unchanged before the
   step returns.
5. The receipt, trust rows and document-grant consumption are written as today, on the same client.
6. **No other step writes a stock fact (read item 7b).** With a per-step baseline, the kernel no longer sees the
   whole transaction. The coordinator closes that gap:
   - The enlisted kernel reports its observed per-relation write deltas, and names its **fact relations** (the
     movement table, the posted-balance projection and the effect-reservation companion), all read from its
     compiled binding.
   - At close, after `SET CONSTRAINTS ALL IMMEDIATE`, the coordinator compares each fact relation's whole-Task delta
     in `pg_stat_xact_user_tables` (baseline at `BEGIN`) with the sum of the kernel steps' deltas.
   - Any write outside a kernel step refuses `TASK_FOREIGN_STOCK_WRITE` and rolls back. Control
     `atomic-foreign-fact-write`.

   Deferred triggers fire at `SET CONSTRAINTS ALL IMMEDIATE`, before this observation, which closes §14.4 for Tasks.

Nothing else in the kernel changes: the request-key lock, period lock, negative-stock check, forward/backdate, the
seven-key order and every verifier run exactly as in an owned posting. **ADR-0026 is amended** (Amendment 2026-12-11,
ATOMIC-TASK), and the kernel note gains one row.

### 4.4 The issue grant inside a Task (PARTS), and retry after a rollback

The slip is created inside the Task, so its image cannot be attested before the transaction.

1. **The take set.** After the take step, the gateway derives the issue step's reviewed input. It calls the issue
   executor's `prepareIssueReview` on the held client, which can see the uncommitted slip. It **compares the review's
   (host line, item, location, quantity) set with the take set reviewed in the Task grant**. A difference is
   `stale`.
2. **The grant.** Only then does the gateway mint the issue step's confirmation grant through the mediation authority,
   as a reviewed grant over that derived input. The document executor attests it on the issuer pool as today
   (`platform.inventory_attest_document`, a pure insert, `0099`). The enlisted kernel matches the grant and consumes
   it in the Task.
3. **Retry after a rollback must succeed (read item 1).**
   - **Ids.** The slip and slip-line ids are derived from the Task: `uuidV5(K, stepId ‖ "slip")` and
     `uuidV5(K, stepId ‖ hostLineId)`. Every attempt drafts the same identities.
   - **The orphan grant is inert.** The grant id is minted fresh for each attempt (`randomUUID`, as for every
     document-stock grant, `G:836`). The attest commits on the issuer login and survives a rollback. That is the one
     write outside the Task's transaction, and it exists because of the login split (LINKED-STEP §3.8 has the same
     shape). No retry ever names that orphan id again. It cannot be consumed: consumption names the grant id and is
     refused after 15 minutes (`0099` `inventory_finish_document`). So it can neither block a retry nor be spent
     later.
   - **Nothing else survives a rollback.** No slip, line, movement, receipt or id survives.
   - **Instants.** The take's instant is the server's clock at each attempt. No identity or digest that a retry
     compares contains it. Values the page generates (`generated: uuid | instant`, S2's put-away ids and instants)
     are minted once per `K`. The web runner keeps them in its task state and resends them on Retry (`W:784-816`,
     `current.generated`).
   - **Acceptance.** Refuse the move after the attest. Fix the cause. Retry with the same `K` succeeds once. Control
     `atomic-retry-grant-pinned-to-dead-slip`: random slip ids make the retry's image differ from what the stock
     guard and the Task review expect, so the retry test reds.

## 5. The declaration

### 5.1 Shape (module definition and canonical model)

A surface action (Task) gains one optional key. Steps keep their existing shape, including `{source: 'step'}` and
`{source: 'generated'}` bindings.

```ts
interface SurfaceAction {
  // … existing: actionId, label, inputs, steps, rows, presentation …
  commit?: 'together';   // absent = step by step (today's behaviour); the only other value is reserved
}
```

`commitsAlone` and its compensation are **not** added in S1. The shape is reserved in this note (§3 C, §13 Q3) and
the schema refuses unknown keys.

**PARTS adoption.** `declareLineStock` emits a take on the move (`take: {when: 'move'}`) as **one `together` Task per
take move**, on the record's page, labelled with the move (for example "Parts used"). Its steps:

1. the take (`line_stock_take` on the record);
2. the slip's issue (`recordId` bound to `{source: 'step', stepId: <take>, field: 'recordId'}`, the rest derived
   inside the Task, §4.4);
3. the move (`recordId` and `expectedRevision` from the record).

The standalone "Take {noun} from stock" button is **not** emitted for a take-on-move binding (owner answer A). The bare
move stays guarded by `requireNothingWaiting` as the backstop.

**Nothing to take (read item 2).** The take executor builds its plan for the record at review time, read-only, in a
rehearsal that rolls back:

| plan | when | what the Task does |
|---|---|---|
| `take` | outstanding lines | draft the slip (ids from `K`), then confirm it, then move |
| `adopt` | a Ready slip is already waiting from before this change | confirm that slip, then move |
| `nothing` | labour-only lines, parts already taken, a reopened record with everything taken | take no stock lock; the take step is skipped because its plan says `nothing`, and the issue step, which reads the take's result, is skipped with it (generic rule: a step that reads a skipped step's result is skipped); the move runs |

Each of the three has an acceptance test. A `nothing` plan that meets outstanding lines under the lock is refused by the move's own guard
(`requireNothingWaiting`), which is safe: nothing commits.

**Take and confirm alone are refused on a take-on-move record (read item 3, owner answer A).** The server refuses both
outside a held Task, with `LINE_STOCK_TAKE_ON_MOVE`: "Use Parts used; it takes the parts and moves the order together."

- The draft refuses when the binding has `host.takeMoves`.
- The document issue refuses when the slip's host binding (found in the pinned catalog) has `host.takeMoves`.

That covers the page, the agent, an API caller and an old open page. Put-away (S2) is different: creating a draft
transfer on its own is a legitimate action, so S2 refuses nothing standalone. Control
`atomic-take-alone-on-move-record`.

### 5.2 Compiler checks (`packages/canonical-model/src/surface-composition.ts`, refusal reasons `task.*`)

1. Every step's operation has an executor that joins a Task: the interpreter for record moves, or a capability
   executor marked `joinsTask`. Otherwise `task.stepNotEnlistable` names the step. This is checked at activation,
   where the capability table is known, and refused at compile for the operation kinds that can never join
   (workflow start, import, create with `each`).
2. **One confirmation.** A `together` Task with any `humanRequired` step needs a Task grant (§6.3). Ordinary per-step
   grants are not accepted for its steps (`task.confirmation`).
3. **Bounded.** At most 8 steps and no `each` step in S1 (`task.bound`). This bounds the stock lock hold (§8). Per-row
   `together` Tasks are S2 (put-away has none).
4. **Stock identities come from the reviewed plan.** They come from the take executor's plan or the reviewed bindings,
   never only from a value an earlier step generates (`task.stockIdentityUnplanned`). For an issue-review step this
   means the only binding is `recordId`, and the rest is derived in the Task (§4.4).
5. **No nesting.** No step's operation may start a workflow, run an import or be another Task (`task.nested`).
6. **Reader floor.** A `together` Task raises the surface reader floor (§11). An older reader refuses the release.

### 5.3 Coverage decision

- **Compiler support cell:** `compoundAtomicEffect` (plan §5.12) moves from reserved to supported for `together` Tasks
  over steps that can join; compensation stays reserved.
- **AI-COVERAGE:** a `together` Task is one plannable entry in the business map (§10). The reachability test gains a
  row per Task, not per step.
- **Drafter:** the Customize patch is S3. Until then it is a dated exception in AI-COVERAGE §6.

## 6. Permission model (restated, read item 4)

1. **Every step is authorized under its own operation's policy, inside the transaction, before any write is visible.**
   - Each step runs through `invoke` on the held client, so its own decisions run there: the boundary,
     `definition.permissionId` in the record's stored company (`G:1798-1819` for record steps,
     `prepareAuthorization` plus three read-back decisions for capability steps), read-back and company read scope.
   - Policy reads use the Task's connection (`recordWriterPolicyClient`), and a record created by an earlier step is
     visible to them.
   - Nothing commits before the last step passes, so a late `DENY` rolls everything back.
   - The interpreter's existing epoch pin (`lockedPolicyVersion`, `I:1915`) holds the policy epoch for the rest of the
     transaction.
2. **Predictions before `BEGIN`.** At review and at confirm, the gateway predicts each step's operation permission in
   the planned company. This only hides the confirm button and fails fast with the §9 sentence. It is a prediction,
   never the decision.
3. **No inherited authority.** A Task has no permission of its own that stands in for a step: it may run if and only
   if every step may. Permission to take stock does not authorize **Parts used**, and the reverse. The boundary
   permission is evaluated for each step, as in `invoke`.
4. **One confirmation.**
   - A `together` Task with a `humanRequired` step gets one reviewed Task grant (HMAC, minted by the mediation
     authority, `G:747`).
   - The grant binds: tenant, environment, principal, release, fence, Task action, record, the digest of every
     page-resolved step input (including expected revisions), and each step's reviewed plan (the take set).
   - Step grants are minted by the gateway inside the Task, after the Task grant is verified and the derived input
     matches the reviewed plan (§4.4).
   - The `WORKFLOW` and `IMPORT` channels get no Task grant and are refused for such Tasks, as for LINKED-STEP.

## 7. Idempotency and retry

- **One Task key `K`.** The page mints it at the first confirmation and Retry reuses it.
  - Step keys: `uuidV5(K, stepId)`.
  - Slip and slip-line ids: §4.4.
  - Step grant ids: fresh for each attempt and inert when orphaned (§4.4).
- **Replay, never double-take (ADR-0026 amendment).** Step receipts and the Task receipt commit in the same
  transaction, so after any attempt either all of them exist or none do. A retry with `K` takes the locks and finds
  the Task receipt, then replays the stored result. Otherwise it finds nothing and runs fresh. There is no state in
  which the take committed and the Task did not.
  - In a held Task, **replay authority moves to the Task receipt**. A stored or natural step replay refuses
    (`TASK_STEP_ALREADY_COMMITTED`) instead of returning.
  - A same-key Retry still cannot double-take: it replays at the Task level before any step runs.
- **A crash** before `COMMIT` leaves nothing; PostgreSQL rolls back the dropped session. A crash after `COMMIT` means
  the retry replays. The runner's "Earlier steps may have committed" (`W:3900`) is never shown for a `together` Task.
- **A new session** (new `K`) after a committed Task is a new request. PARTS refuses on the host's moved revision.
- **Task receipt storage:** the existing semantic receipt, keyed by (tenant, environment, Task action id, `K`) and
  written by the trust service. The receipt's action id is a canonical id and the surface action id is one. **No
  migration.**

## 8. Locking order and deadlock behaviour

**Order inside a Task** (extends ADR-0026/0027, never reorders it):

1. identity (staff account, session);
2. **all stock identity advisory locks, ascending**;
3. the Task request key;
4. each step's request key, as the step runs;
5. row locks in step order (host `FOR UPDATE`, then rows the steps create).

No stock lock is taken after step 2 (§4.3 item 2).

- **Task against Task, and Task against a standalone posting:** both take their stock locks first, ascending, so there
  is no cycle on stock. A standalone posting never takes a Task key.
- **Task against line edits and reopen (PARTS):** they lock the host (`FOR SHARE` or `FOR UPDATE`) and take no stock
  lock, so there is no cycle. They wait for the Task, or the Task waits for them.
- **Identity drift.** The plan-time read is a proposal; the locked read is the authority. After the host is locked, the
  take re-derives the take set from the lines. A line edited after the review gives a different take set, which is
  `stale` and rolled back. A take set whose identity was not planned refuses `TASK_STOCK_NOT_PLANNED`.
- **Deadlock and timeout.** A row-row deadlock that PostgreSQL detects (`40P01`), or a lock timeout (`55P03`), aborts
  the whole transaction. The coordinator retries once, then says "Something changed while you confirmed; try again.
  Nothing was changed."
- **Hold time.** The wait is an owner setting with default 15 s (§13 C), and a retry can double it, to about 30 s
  (read item 11). S1 measures the PARTS Task's hold and records it in the packet record.

## 9. What the person sees on refusal

One sentence: **what was not done, why, and that nothing was changed.** The step's own refusal code is mapped by the
existing catalog (`apps/web/src/message-catalog.ts`); the Task adds only the frame.

| case | sentence |
|---|---|
| stale revision (any step) | "Parts used was not done: RP-4 changed since you opened it. Nothing was taken from stock. Check and confirm again." |
| guard refusal | "Parts used was not done: {the guard's sentence}. Nothing was taken from stock." |
| permission (predicted at review) | no confirm button: "You can't do Parts used on Repair orders, so the parts can't be taken here." |
| permission (changed at confirm) | "Parts used was not done: you are no longer allowed to do Parts used. Nothing was taken from stock." |
| record not found | "Parts used was not done: RP-4 can't be found. Nothing was taken from stock." |
| not enough in the van / closed period at the issue | "Parts used was not done: {the issue's sentence}. Nothing was taken from stock." |
| deadlock / timeout after one retry | "Something changed while you confirmed; try again. Nothing was changed." |
| connection lost during `COMMIT` | "We could not confirm it was saved. Press Retry; it will not take the parts twice." |
| Retry after a committed Task | "Already done." with the stored result (§4.1 step 1) |

The inputs stay on the page. Retry reuses `K` (§7). The non-accepted attempt is on the record's history: "Sam tried
Parts used; not done: RP-4 had changed."

## 10. The AI agent's view

- The business map lists a `together` Task as **one** plannable operation (`task:<actionId>`), with its steps shown as
  its effects (stock out of the van, RP-4 → Parts used).
- The agent tools are in S1 (read item 9):
  - `erp_plan` returns the Task review (the take set) and one confirmation card.
  - `erp_execute` calls `invokeTask` once, with one `K`.
  - `erp_verify` reads the Task receipt.

  A refused Task is one refusal with the §9 sentence. The agent has nothing to clean up and no partial state to reason
  about.
- **The agent cannot split the Task to get a half state.** On a take-on-move record, the take and the issue are refused
  outside a Task (§5.1, owner answer A), and the bare move stays refused by the line-stock guard until stock is
  settled.
- The agent's plan cap (12 steps) counts a Task as one step.

## 11. Migration and reader rungs

- **Reader rung (surface).** `commit: 'together'` changes what a reader must do with existing keys. An older reader that
  ignored it would run the steps one by one, which is the exact harm. So the key raises the surface reader floor to a
  new `ATOMIC_TASK_SURFACE_READER`. **Its number is provisional:** the next free rung on the base, assigned at merge
  by `scripts/renumber-rungs.mjs`. No test or record writes a literal number (read item 11). An older reader refuses
  the release; a Task without the key keeps today's floor. Steps are unchanged operations, so there is no
  operation-reader rung.
- **Capability fact.** Activation refuses a `together` Task whose steps cannot join (§5.2 item 1).
- **Migration.** None. The Task receipt is a semantic receipt (§7). Pre-tenant (ADR-0066): no transition element.
- **Lineage.** PARTS emits a new action shape under the strict `lineStock/v1` key; S2's binding is not yet on `main`.
  `item_put_away` (S2) gains the key as a rung-raising change.

## 12. Slices

Each slice is one vertical, merged on CI green. S1 and S2 both enter the posting kernel, so they run one after the other
(AGENTS.md §3). Every control is named by the harm it guards. Each control has a test it reds; it is run red and
restored (read item 8).

**S1: the runtime, the web runner, the agent tools, and the PARTS-FROM-STOCK-S2 adoption.** Critical: `K`, the
serializer, and the trust service by content; no migration.

- **Builds:**
  - the coordinator and the held kind `task`;
  - the kernel's enlisted mode;
  - the serializer registry;
  - `G.invokeTask` and the Task review/grant;
  - compiler checks 1-6 and the surface rung;
  - the web runner calling `invokeTask` once for a `together` Task;
  - the agent's `erp_plan`, `erp_execute` and `erp_verify` for Tasks;
  - the ADR-0026 amendment and the kernel note row.
- **PARTS-FROM-STOCK-S2.** S1 merges `origin/packet/PARTS-FROM-STOCK-S2` (never rebased) and emits its take move as a
  `together` Task. That resolves S2's STOP (d). S2's fix round (`7f00bebe`) was not re-read. S1 adopts it as is, and
  the Fable read that follows S1 covers both, inside S1's read (read item 9).

**Acceptance** (PostgreSQL, real database):

- (a) RP-4 Parts used with 2 hoses: van −2, RP-4 at Parts used, one slip Taken.
- (b) Each of these refusals:
  - stale revision;
  - guard refusal;
  - move permission revoked between review and confirm;
  - record archived;
  - **not enough in the van at the issue** (a middle-step refusal).

  For each: van unchanged, no slip row, no movement, no grant consumed, RP-4 Open, nothing attested-and-consumed, one
  non-accepted attempt.
- (c) Retry with the same `K` after success replays: one movement set, one receipt.
- (d) Retry after a refusal that came after the attest runs fresh once the cause is fixed, and succeeds once.
- (e) A forced `40P01`: nothing committed, one retry.
- (f) A line edited after the review: `stale`.
- (g) Nothing to take (labour only): the move runs, no lock is taken. Parts already taken: the move runs. A slip
  already waiting: it is confirmed, then the move.
- (h) Take or confirm alone on a take-on-move record: refused (owner answer A).
- (i) **Concurrency:** two Tasks on the same stock. Both commit in some order, or the second refuses on stock. Stock
  never goes below what the order rules allow, and there is no double take.
- (j) **Crash between steps:** the backend is terminated after the take step. Nothing is left: no slip, no movement,
  RP-4 Open. A Retry then succeeds once.
- (k) `TASK_KEY_REUSED`: same `K` with another input.
- (l) `TASK_STEP_ALREADY_COMMITTED`: a step key already used outside the Task.
- (m) `TASK_STOCK_NOT_PLANNED`: an identity outside the held set.
- (n) The `pg_locks` predicate: a positive and a negative key.

**Expected-red controls** (`test/evidence/ATOMIC-TASK-S1.expected-red.json`). Each kills exactly one declared assertion:

| control | what breaks | what reds |
|---|---|---|
| `atomic-take-commits-alone` | the coordinator commits after the issue step | (b) sees van −2 |
| `atomic-late-stock-lock` | the serializer acquires instead of asserting | (m) succeeds |
| `atomic-step-receipt-replays` | a held step replays its stored receipt | (l) succeeds |
| `atomic-permission-only-first-step` | the in-transaction decision is skipped for every step after the first | (b-permission): the move commits and no refusal row is written |
| `atomic-baseline-at-begin` | the kernel's write-set baseline is taken at the Task's `BEGIN` | (a): the drafted slip rows refuse the posting |
| `atomic-savepoint-before-locks` | the coordinator opens a savepoint before the stock locks | a test that rolls back to that savepoint finds the locks gone from `pg_locks` |
| `atomic-reader-ignores-together` | an older reader admits the release | the reader test |
| `atomic-retry-grant-pinned-to-dead-slip` | random slip ids | (d) |
| `atomic-nothing-to-take-blocks` | an empty plan takes locks or refuses | (g) |
| `atomic-take-alone-on-move-record` | the standalone refusal is removed | (h) |
| `atomic-refused-outcome-commits` | the coordinator ignores a non-succeeded step result | the stale case leaves a slip |
| `atomic-receipt-after-precheck` | the receipt lookup moves after the grant check | a committed Task's Retry, after its grant went stale, says "Nothing was changed" |
| `atomic-foreign-fact-write` | the cross-step fact check is removed | a non-kernel write to the movement table commits |
| `atomic-policy-version-unpinned` | the in-transaction policy decision is skipped | a revoked permission commits |
| `atomic-key-reused-replays` | `TASK_KEY_REUSED` is ignored | (k) replays the wrong result |

**Test it yourself:**

1. Build RP-4.
2. Press Parts used.
3. In another tab, revoke Parts used from the role.
4. Confirm. You see the sentence, and stock is unchanged.

**S2: INV-BINS-1 adoption.** Mark interpreter create/update and the transfer post `joinsTask`, and mark `item_put_away`
`together`. INV-BINS' ruling (a)-(c) is withdrawn.

- **The transfer post.** It has the same "document created inside the Task" shape as the issue (read item 10). Its
  `prepareAuthorization` already reads through the joining helpers after S1. If the put-away post is a reviewed
  transfer, its line-set path (`inventory-posting-capability-executor.ts:244-252`) gets the §4.4 rule: compare the
  derived line set with the Task-reviewed put-away line before minting the step grant.
- **Page values.** The page mints the put-away ids and instants (`item-stock-workspace.ts:546`, `:566-568`) as
  `generated` values. S2 pins that Retry resends the same ones (`current.generated`), so the digest matches and Retry
  replays instead of reading `TASK_KEY_REUSED`.
- **Acceptance:**
  - (a) Put away 2: CAL-WH −2, CAL-A1 +2, one posted transfer.
  - (b) Quantity 100 with 4.25 on hand: no transfer row of any state, no line, no movement.
  - (c) Quantity 0 or 19 decimals (line refused): no header.
  - (d) Three refused attempts: zero drafts.
  - (e) Retry after success replays.
- **Controls:** `atomic-putaway-draft-survives`, `atomic-putaway-lineless-header`, `atomic-putaway-retry-double-moves`.

**S3: the Customize offer.**

- **Patch.** Patch kind `addTask` ("Do these together"): record type, button label, ordered steps from the record's
  existing operations, input bindings.
- **Default.** Customize-made Tasks are `together` (Q1, recommended).
- **A step that cannot join is refused, never silently changed (owner answer B).** The review says which step and why,
  in plain words. The patch applies only if the owner explicitly picks "Save each step separately" for that Task, and
  the Task is then compiled without `commit`. Control `atomic-customize-unenlistable-admitted`: compiler check 1 is
  skipped and the patch applies.
- **Approval preview:** "Pressing {label} does {step 1}, {step 2} and {step 3} together; if any cannot be done, none is
  done."
- **Also in S3:** drafter support, an AI-COVERAGE row, and a rental-customize-discovery step under its 90 s limit.
- **Controls:** `atomic-customize-each-step` (apply omits `commit`, so the acceptance test reds on a refused last step
  that leaves a record).

## 13. Owner questions, answered 2026-12-11 (recommendations taken; orchestrator ruling)

- **A. On a "take on the move" record, Take and confirm cannot be pressed on their own.** Only the Task does them
  (§5.1). A business that wants a separate Take button declares a button take (`take: {when: 'button'}`).
- **B. S3: a Customize Task with a step that cannot run inside the shared transaction is refused**, unless the owner
  explicitly picks "Save each step separately". It never silently becomes step by step (§12 S3).
- **C. The wait is an owner setting.** Others posting the same items wait for a running Task. The limit is an owner
  setting, `stockWaitSeconds`, default **15 s** (the note's recommendation and the kernel's current
  `lock_timeout`). S1 reads the kernel constant. The setting's page is filed with S3, where Customize owns settings;
  until then the default is the value.
- Q1 (Customize Tasks together by default): yes, as recommended, in S3.
- Q3 (an owner-declared undo step): not now. The shape is reserved and refused.
- Orchestrator item: the ADR-0026 amendment is accepted with S1.

## 14. For the design read (where this could still be wrong)

1. **Answered:** every role may read `pg_locks` (a view over `pg_lock_status()`, executable by `PUBLIC`). S1's
   test (n) proves it as the runtime login.
2. **Pool sizing.** The mid-transaction issue attest uses the issuer pool, which is a separate login and a separate
   pool from the runtime pool. A Task holds one runtime connection and borrows one issuer connection briefly. The two
   pools cannot exhaust each other. S1 records the pool sizes in the packet record.
3. **Answered by the fold:** the trust service joins the held client (§4.2). Its receipt lookup runs per step and
   refuses a stored receipt. The Task receipt is the one the gateway replays (§4.1 steps 1 and 6).
4. **Closed for Tasks:** deferred constraint triggers fire at the coordinator's `SET CONSTRAINTS ALL IMMEDIATE`, before
   the cross-step observation (§4.3 item 6).
5. LINKED-STEP inside a `together` Task: its booking engine locks ownership trees after the Task's stock locks. No
   booking path takes a stock lock (none found). S1 does not put a linked move inside a PARTS Task.

## 15. Design read folded (2026-12-11)

Read: `docs/execution/reviews/ATOMIC-TASK-DESIGN-read.md` (BUILD-WITH-CHANGES; orchestrator ruling: option A, items
1-12 and owner answers A-C).

| item | where it is folded |
|---|---|
| 1 retry of a rolled-back Task can never succeed | §4.4: ids from `K`; grant fresh for each attempt and inert when orphaned; acceptance (d); control `atomic-retry-grant-pinned-to-dead-slip` |
| 2 nothing to take | §5.1 plans `take` / `adopt` / `nothing`; §4.1 step 5 (an empty set takes no lock); acceptance (g); control `atomic-nothing-to-take-blocks` |
| 3 the harm is reachable step by step | §5.1: take and issue refused outside a Task on a take-on-move record (A); acceptance (h); control `atomic-take-alone-on-move-record` |
| 4 permission before `BEGIN` is not achievable | §6 restated; §4.2: steps join the held client, and policy reads use it; §4.1: every step through `invoke` (shared admission) |
| 5 kernel exits and session state | §4.3 item 1: every `BEGIN`, `COMMIT`, `ROLLBACK`, reset and release enumerated; §4.1 steps 7 and 9; control `atomic-refused-outcome-commits` |
| 6 "Nothing was changed" for a committed Task | §4.1 step 1: receipt first; §9: commit-uncertain sentence; control `atomic-receipt-after-precheck` |
| 7 kernel guarantees that change | §7 and the ADR-0026 amendment (replay authority moves to the Task receipt); §4.3 item 6, the cross-step fact check; the kernel note row |
| 8 controls without a red | §12 S1: each control has the test it reds; added (b-middle), (k), (l), (m), (n) and controls for items 1, 3, 5, 6 and 7b |
| 9 slices | §12 S1 includes the web runner and the agent tools; S2's fix round is adopted unread and covered by S1's read |
| 10 S2 transfer and page-generated values | §12 S2 |
| 11 numbering and lock hold | §11: provisional rung, no literal numbers; §8: about 30 s worst case, measured in S1 |
| 12 `pg_locks` predicate and fulfillment | §4.3 item 2: exact predicate; the rule sits in the serializer, so it binds `fulfillment-lifecycle.ts` too |
| A / B / C | §13 |
