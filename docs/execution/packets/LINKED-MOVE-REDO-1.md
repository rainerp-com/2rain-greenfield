# LINKED-MOVE-REDO-1 — confirming a move on one record also moves the record it links to

Status: Built (merged at 8859de0b7); integrated batch-241 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50240439658

Base `origin/claude/batch-239` `357561176`; branch `packet/LINKED-MOVE-REDO-1`. No migration, no new grant or permission, no `.github` change; one operation reader rung (127). Critical path touched: `release-verification-service.ts` (the witness also requires a move line to review as an empty link; it only refuses more). Also touched: the trust service and the interpreter. Stops: none.

## What the base already did, and what was missing (survey, brief step 1)
- **LINKED-STEP S1/S2** (integrated): a person's confirmed move on A also does a booking Hand over or Return on the B that A's stored link names, in A's transaction, under a reviewed grant, permission checked on both, one `linked_step_runs` row. Only booking operations were linkable.
- **CROSS-RECORD-RULES-S1** (`guardMove` linkedIn): A's move *waits* for B's stage. It reads B and never moves it.
- **Task block** (`composition.actions`, up to 12 steps): each step is its own request with its own key, run in order. It is **not** one transaction on this base. A step whose move has a linked step is shown as a link to the record page's review (A6), never run in one click. The only same-transaction multi-record paths are X5-DOCGEN-3 `furtherCommands` (same action) and the linked step itself.
- **Missing compared with PR #242** (LINKED-STEP-MOVE-S1): a linked step whose operation is a *lifecycle move* of B (`operationKind: 'move'`). That means admission M1-M11, move review lines, B's permission decided at confirm (`authorizeLinkedMove`), B's by-hand move run inside A's transaction (`#runLinkedMove`), B's own child evidence, the release witness and the Customize sentences.
- **Not taken from #242:** migration 0141 (the `linked_move_runs` join table, its two definer functions with EXECUTE grants, the `contact_decision_edge` re-declaration) and B's page block that read that table.

## Claims
1. `addLinkedStep` on any owner-built pair (one company, a stored link) may name a move of the linked type. It compiles to `effect.linkedSteps[0]` with `operationKind: 'move'`. A release declaring one asks for operation reader 127 (`LINKED_STEP_MOVE_OPERATION_READER`; an older runtime refuses it).
2. Admission refuses, each with its own sentence: a move not confirmed by a person, one needing approval, one with values, or one with its own step (M1-M4); progress, booking, posting or stock bindings, and line moves (M7, M8); a customer Decide move as either side, and a type customers sign or decide on (M9-M11).
3. Review: a second eligibility call for B. B's state and number are shown only to someone who may read B. The token carries `{stepId, targetRecordId, targetRevision, expect}` only.
4. Confirm, in A's transaction after A's UPDATE: B is found again through A's link and compared with the review (id, revision, outcome). B's company must equal A's. The policy epoch is locked and must equal A's. B's permission is decided on the write connection. B then runs the by-hand body (`#runLinkedMove`: the same parse, guards, rules, parent locks, writer and error translation as a manual press). Any refusal raises, so A rolls back with it.
5. Audit: B's move is its own accepted invocation, change document, event and outbox row (the trust service's `linkedCommands`, bound to A's release, correlation and channel). A's change document lists the step and B's change document id.
6. Replay: the same key returns A's stored receipt. The same grant under a new key is refused (M-T9).
7. Customize: the shared catalog (`linkedStepTargets`) behind the screen form "A move on X also does a step on a linked record" and the assistant now also lists the linked type's moves that admission accepts. The form and the drafter produce the same `addLinkedStep` member. The logistics discovery pin L46 ("completing the last stop also marks the shipment Delivered") now compiles.

## Decisions
- No migration: the join table was the only reason for one, and it needed two new EXECUTE grants, which the brief forbids. B's own evidence plus A's change document carry the audit. B's page has no "moved by Delivery …" line: its normal history shows the move.
- M10 (a stepped move is never a customer Decide move) is enforced at compile only. The definer re-declaration in #242 was a second layer for the same rule, and S1's booking steps rely on compile-time admission the same way.
- Atomicity uses the linked-step path, not the Task block. On this base the Task block is not transactional (brief premise corrected); the linked step is the one place where both moves share A's transaction.
- `furtherCommands` (base) and `linkedCommands` (port) are both persisted in the trust service, furtherCommands first.
- B's re-derivation of header-dependent lines (G16-LINKED-READS-S2, landed after #242) is not called: it acts only on patch fields, and a linked move's patch is empty.
- Shards: move journey in `postgres-104` (estimate 205 s, local 154 s), controls file in `postgres-111` (190 s, local 180 s; new at the batch-241 merge, where 102 and 104 ran over the 480 s budget).
- #242's 15-control manifest is not carried. Several of its controls mutate the dropped migration. This packet's three controls are the ones the brief names.

## Controls (`test/evidence/LINKED-MOVE-REDO-1.expected-red.json`)
| Name | Claim | Mutant → red |
|---|---|---|
| `linked-move-denial-raises` (was `linked-move-atomic`; CONTROLS-MAIN-1) | a denied right on B's move is raised; it does not prove both-or-neither, `linked-move-own-transaction` and `linked-move-refusal-kept-half` do | the denial returns instead of raising → M-T7 ("Missing expected rejection") |
| `linked-move-permission` | B's move needs B's permission, decided inside A's transaction | DENY ignored in `authorizeLinkedMove` → M-T7: visit sent out without the permission |
| `linked-move-replay` | a replay never runs the step again | stored receipt treated as a miss → M-T9 is refused by A's revision check instead of returning the first invocation |

The replay control pins the first of three layers (receipt, A's revision, B's reviewed revision and from-state). No single mutation produces a second move. The reverse direction (B moved, A fails at commit) is a structural test, M-T17: a deferred fault on A's row, and both records stay put.

## Gates
- Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). Prettier and eslint clean on every touched `.ts`/`.json`. `node scripts/regen-shared.mjs --check`: current.
- Unit: `test:unit:core` 2534/2534; walkthroughs `rental-customize-discovery` and `logistics-discovery` 144/144; `linked-step-move` 16/16.
- PostgreSQL (apt PostgreSQL 16 via fake-docker): `linked-step-move` 13/13 (154 s), `linked-step-move-controls` 3/3, `linked-step` (S1) 14/14, `linked-step-return` 7/7.
- Expected-red (`expected-red.mjs run`, committed tree): 3/3 killed as declared and restored.
- Full CI: not dispatched (rides the orchestrator batch).

## Test it yourself
1. `node --import tsx --test test/unit/linked-step-move.test.ts` (about 1 min).
2. In Customize, make two record types in one company, e.g. Visit (Reserved → Out, action "Send out") and Delivery (Open → Completed, action "Complete") with a link Delivery → Visit. Then add `{"kind":"addLinkedStep","entity":"<delivery>","action":"Complete","link":"<delivery_visit>","operation":"<visit send out operation>"}`. The preview says completing a Delivery also moves the Visit from Reserved to Out. Approve and activate.
3. Open a Delivery linked to a Reserved Visit and choose Complete. The page says it will also move the Visit to Out. Confirm: the Delivery is Completed and the Visit is Out, both in one step.
4. Send the Visit out by hand first: Complete says it is already Out and does not move it again. Return the Visit: Complete shows the reason instead of the button.
5. Remove your Send out permission and Complete again: the page says you can't send out visits, and nothing changes.
6. With PostgreSQL: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/linked-step-move.test.ts`.

## Review

Review: ACCEPT. The integrator added the language coverage decision `test/fixtures/g2/language-conformance/decisions/LINKED-MOVE-REDO-1.json`, marked unobserved. Follow-up: control `linked-move-atomic` does not actually remove atomicity (done by CONTROLS-MAIN-1). Reader rung after integration: linked move 127. Control tests run in PostgreSQL shard 111.
