# X2 · A posting transition can start a workflow

Lane P · Critical · Proposed design on `1292f2e2` · Repair-shop gap G27

A repair shop wants one inspection task when a work order goes from Ready to Posted.
Today, adding a posting block makes even an otherwise valid workflow on that machine fail to compile.
Removing the workflow gets past that refusal but loses the task. The shop should be able to keep both.
See row 9 and G27 in `origin/notes/GAP-DISCOVERY-repair-shop:docs/design-notes/gap-discovery-repair-shop.md:41,60`
and X2 in `origin/notes/CROSS-BUSINESS-GAPS:docs/design-notes/CROSS-BUSINESS-GAPS.md:33`.

## One fact for a move

**Rule 17. Whenever a governed writer changes a company-owned record from one declared state to another, it records the same `recordTransitioned` fact in the transaction that made the move.**
Rental and repair can queue an inspection, distribution can queue packing after a stock issue, fabrication can schedule a quality check,
logistics can open a freight-bill follow-up, and a handyman can queue an invoice reminder. All five use the same trigger unchanged.
Across all five, the same admission, lock order for each engine, retry, authority and reader rules apply. The package chooses the states
and the follow-up. The engine still owns stock, money, tax and the decision to accept the post.
Rule 19 keeps work orders, invoices, account roles and operation names out of the shared emitter, compiler rule and consumer.

The generic writer pins the old state and revision in its UPDATE and gets the company from the changed row.
It calls `recordTransitions` on that connection. Its SQL definer, `north_star_internal.record_transitions`, checks the governed action
and re-reads exactly one row at the new state by tenant, environment, company and record. It inserts a `transitioned` occurrence.
The writer's ordinary trust outbox insert seals the batch to its domain event. A deferred key rejects an unsealed fact at commit.
Use that same definer from SQL and its existing wrapper from TypeScript, whether or not a workflow currently subscribes.
The transaction carries the release and invocation. The engine supplies the changed row and its bound IDs. [Generic UPDATE][generic] · [Wrapper][wrapper] · [Definer and command key][occurrence] · [Batch seal][seal]

## Which subscriptions compile

**Admit a subscribed machine when its writers account for all its moves and every command that can satisfy the subscription emits the fact.**
Keep the existing active stored type, required owning company and active create-operation checks. Resolve the machine and its state field by ID.
Combine active generic transition operations with moves declared by registered engines from this release's validated bindings.
Each declaration gives the record type, machine, field, old and new state IDs, and command or timer source. Names and labels carry no authority.
The posting block contributes its own header/field/from/to edge. Its terminal state is deliberately unreachable by generic transitions.
An open-item binding supplies its actual issue, optional void and settlement moves. Cover apply and unapply on each affected item
so an unqualified “enters Open” includes a reopened item. “Issued into Open” pins Draft as its source.
Zero-total issue goes from Draft to Settled. An edit that leaves the state equal, a creation and an initial-state backfill supply no move.
[Current admission and refusal][compiler] · [Block contract][block] · [Open-item state binding][item-binding] · [Issue outcome][zero]

Refuse an unexplained writer or edge on the machine, a trigger relying on a missing or retired binding, and a from/to pair with no declared move.
Refuse the whole destination if any timer can enter it, even with a command-only from filter. A timer can carry the release that armed it.
Use the same targets in Customize. WORKFLOW-3 s1b supplies the provider and timer precedent. Its `engineFactChanged` member
is for a separate engine-owned subject, such as a booking commitment. A document uses the existing `kind: recordTransitioned`, `triggerVersion: v1`.
The proposed amendment to ADR-0073 A1 extends O1/Q3 to governed engines that declare and emit their moves. Q3 reserves that decision for the owner.
Keep the writer inventory fail-closed for other executors. Existing stock status choices qualify only once bound to a real machine.
An inventory document posting or a future engine then uses the same contract. X2 needs no conversion of legacy receipt events.
[A1 rulings and s1b][a1] · [Engine declarations and timer rule][providers] · [Writer inventory][inventory] · [Customize targets][customize]

## Commit order

**Finish the business locks and writes, append the occurrence, then let the existing outbox seal it before commit.**
For a document, keep grant → active release pointer → policy epoch → header FOR NO KEY UPDATE → company master.
Preserve R4's ordered (company, record, rule) keys where applicable, closed-through row, map row where used, account IDs ascending,
balance keys ascending, and journal counter last among journal locks. Keep one journal writer call. After the guarded header flip
affects exactly one row, pass its stored identity/company and checked old/new state to the definer on the same connection.
[ADR-0093 R4 and document amendment][r4] · [Document post and state check][document-sql]

For open items, consume the grant and check release and policy first. Issue freezes the header before reading lines, completes tax
and supplied-line checks and takes the document number. Void releases supplied lines and takes the counterparty lock before the item.
Apply/unapply lock touched items in record-ID order. Collect each actual move from the locked pre-image and successful UPDATE RETURNING.
Flush after all item checks and, for issue/void, after `open_item_post` has finished its journal work and written its disposition.
One outer flush covers untaxed, taxed and payable paths, including an issued item that legitimately writes no entry. Nothing infers a move from journal lines.
[Core lock order][item-locks] · [Executor dispatch][dispatch] · [Issue, void and multi-item updates][item-updates] · [Posting disposition][post]

The G12 variants delegate older issues and voids. See `db/migrations/0086_open_item_taxed_posting.sql:265–348` on
`origin/packet/G12-S2-TAXED-POST` and `db/migrations/0087_open_item_payable_posting.sql:232–319` on `origin/packet/G12-S3-PAYABLES`.
For a bound stock document, preserve stock identities → request key → source rows → period. Emit only on the fresh-write path after replay branches.
The emitter reads an already locked row and appends under this transaction's key. It takes no consumer, workflow, or new business-row lock.
Only the worker claims committed facts. The post never waits for a workflow to run. [Stock lock order][stock] · [Inventory trust write][stock-write]

## Retry, authority and reader floor

**One committed move has one occurrence and one start per eligible matching workflow, however many times the command or claim is retried.**
After current authorization, an exact gateway receipt replay returns its stored IDs before re-entering posting or emission SQL.
A reused key with different input or principal conflicts. A later genuine move between the same two states gets a fresh occurrence.
One command may move several records once each. The scoped command key rejects a second transition for the same record in that command.
An engine that moves one record twice per command needs a distinct occurrence key before admission. Keep the existing start key
(tenant, environment, occurrence ID, stable workflow ID). Disposition and start commit together after release/fence, match and causation checks.
[Receipt replay before mutation][replay] · [Unique start key][start-key] · [Consumer match and claim][claim]

**The fact identifies the work and its company, and each effect uses the workflow's own process authority.**
The poster is audit provenance. The worker uses the pinned verified definition, automation principal and current company grants.
It can create the permitted inspection task. A reversal or re-post must use a released Semantic Operation, pass current policy,
and obtain the required fresh human confirmation for the exact plan and fence. The source grant cannot authorize it. [ADR-0073 R1–R4 and Tier B][authority]

**Rule 13 requires a reader floor wherever an older writer could load the release and silently omit a subscribed fact.**
Assign one new surface reader rung to releases with a subscription relying on engine moves (provisional 71 above this base's 70, renumber at integration).
Generic-only triggers keep 55 and engine facts keep 58. Derive the required floor from the workflow and released writer bindings in compile,
activation verification and request load. Reject an understated floor. No new trigger bytes, operation binding version or SDK event shape are needed.
At build time check both an engine subscription and a generic-only release. Record rule 21(c)'s preceding-binary proof in FIRST-TENANT-OWED.
Before the first tenant, run that binary against both. Require `UNSUPPORTED_RUNTIME_CAPABILITY` on the new release and a successful request on the older one.
[Trigger rungs][rungs] · [Compile floor][compile-floor] · [Verification][verify] · [Request load][load] · [Base maximum][maximum]

## One build slice and its controls

**Ship the follow-up from declaration to worker claim in one Critical slice.** Wire binding resolution, writer calls, floor gates and the writer inventory together.
Test it yourself with two workflows, one for Draft → Open and one for Open → Void. Issue a positive invoice, retry the same request, then void it.
The worklist should show one issue task and one withdrawal task linked to that invoice in its company. Compare their distinct occurrence IDs in the run records.
Exercise Ready → Posted through the document definer and issue/void through each released G12 binding. Require the same trigger payload for the same move.
Use the existing two-company transition and repeated claim test as the starting point for the controls. [Existing test][existing-test]

| Fault introduced | Discriminating observation |
| --- | --- |
| Re-enter the mutation on receipt replay | Lose the successful issue response, retry its key, then race two claims. Require the original receipt IDs, one entry, one occurrence and one start. Trip a probe if posting SQL is entered twice. |
| Commit the fact outside the posting transaction | Force a deferred failure after the seal. A separate connection sees Draft, zero entries and zero occurrences for that issue. Claim starts zero runs. |
| Supply the wrong record or company | Give the poster access to A and B, with A selected. Issue B's invoice while A has a decoy already Open. Require the occurrence and run to identify B's changed row by tenant, environment, company, type and record ID. |
| Report the issue edge for every call | Issue a positive invoice, void it, then issue a zero-total invoice. Observe exactly Draft → Open, Open → Void and Draft → Settled, each on its own subscribed workflow. |
| Take the consumer lock during emission | Hold the consumer advisory key on A. Pause poster B after its journal counter lock. Have A post a second document to that counter, observe the wait, then release B's barrier. Both posts must commit and both facts seal. The inverted lock produces SQLSTATE `40P01`. |
| Use the poster's authority for a workflow effect | Grant the poster a released reversal. With a task-only automation principal, create a task, then request reversal. Require the task audit to name the automation principal, a denied money effect and only the original entry. |
| Advertise a writer that cannot report every entry | Add a timer route into an otherwise covered state, then separately remove an engine declaration. Compilation must name the offending state or machine in each case. |
| Derive the floor from trigger kind alone | Give a subscribed release its old generic floor and require refusal at verify and load. A generic-only release still loads at its existing floor. |

## Questions for the design read

1. Which writers should the owner admit under A1/Q3, including a block with no generic operation for its terminal edge? Require the active binding and the guarded, emitting write to the same header and field.
2. Can “entered Open” miss an unapply or confuse a zero-total issue? Require complete writer coverage and emit the actual before/after pair for each changed record.
3. Could a delegated G12 post emit twice or wait on the worker? Keep the open-item emission at the outer transaction tail and give the emitter no consumer lock.
4. Can an older writer accept a subscription it cannot serve? Gate releases that rely on an engine move at the new surface rung and retain the preceding-binary proof as first-tenant debt.

[generic]: ../../packages/postgres-provider/src/module-runtime-interpreter.ts#L2937
[wrapper]: ../../packages/postgres-provider/src/record-creation-occurrences.ts#L53
[occurrence]: ../../db/migrations/0075_record_transition_occurrences.sql#L35
[seal]: ../../db/migrations/0070_record_creation_occurrences.sql#L74
[compiler]: ../../packages/compiler/src/workflows.ts#L333
[block]: ../../packages/canonical-model/src/document-posting.ts#L278
[item-binding]: ../../packages/canonical-model/src/open-item.ts#L671
[zero]: ../../packages/postgres-provider/src/open-item-capability-executor.ts#L1058
[a1]: ../decisions/ADR-0073-workflow-isolate-and-authority.md#L448
[providers]: ../../packages/canonical-model/src/engine-facts.ts#L82
[inventory]: ../../test/architecture/record-state-writers.test.ts#L87
[customize]: ../../packages/postgres-provider/src/customization-service.ts#L1433
[r4]: ../decisions/ADR-0093-ledger-and-posting-rules.md#L220
[document-sql]: ../../db/migrations/0079_ledger_document_post.sql#L223
[item-locks]: ../../db/migrations/0076_open_items.sql#L7
[dispatch]: ../../packages/postgres-provider/src/open-item-capability-executor.ts#L546
[item-updates]: ../../packages/postgres-provider/src/open-item-capability-executor.ts#L1332
[post]: ../../db/migrations/0083_ledger_open_item_post.sql#L275
[stock]: ../architecture/posting-kernel-guarantees.md#L11
[stock-write]: ../../packages/postgres-provider/src/inventory-posting-service.ts#L1754
[replay]: ../../packages/postgres-provider/src/trust/postgres-trust-service.ts#L191
[start-key]: ../../db/migrations/0070_record_creation_occurrences.sql#L232
[claim]: ../../packages/postgres-provider/src/workflow-consumer.ts#L420
[authority]: ../decisions/ADR-0073-workflow-isolate-and-authority.md#L32
[rungs]: ../../packages/canonical-model/src/workflows.ts#L15
[compile-floor]: ../../packages/compiler/src/projections.ts#L795
[verify]: ../../packages/postgres-provider/src/release-verification-service.ts#L863
[load]: ../../packages/postgres-provider/src/request-runtime-view-service.ts#L1060
[maximum]: ../../packages/canonical-model/src/unique-scope.ts#L8
[existing-test]: ../../test/postgres/workflow-record-transitioned.test.ts#L343
