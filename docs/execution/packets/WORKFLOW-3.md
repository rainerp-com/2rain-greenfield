# WORKFLOW-3 · Lifecycle and date workflow triggers

**Slice 1 · recordTransitioned, BUILD 2026-11-28.** Critical (migration, activation-adjacent definers, grant SQL; rule 18). Design: `/home/rvham/2rain-missions/WORKFLOW-3-design.result.txt`; Fable design read APPROVE WITH AMENDMENTS (B1-B8 and STOP checks 1-6 for s1). Owner rulings O1-O4 (2026-11-27) and orchestrator ruling Q3 (2026-11-28) are recorded in ADR-0073 A1. Migration 0075 and surface rung 55 were assigned at TRAIN-Y (provisional 0074 and 54 collided with ACCOUNTING-1's 0074 and BILLING-1's 54). One Customize member widened (saveWorkflow's trigger union).

CI tier: full https://github.com/AnserBeg/2rain-greenfield/actions/runs/46133712994

## What slice 1 adds

- Trigger member `{kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId, toStateId, fromStateId?}` (strict, add-only). The event is `TriggerEvent` with `fromStateId` and `toStateId`. The record type, the target state and a pinned from-state are literals.
- Admission (compiler `workflows.ts`): the type is admitted as for recordCreated. In addition, its machine must have every declared transition performed by an active generic transition operation (ruling Q3), the target must be entered by one of them, and a pinned from-state must have an admitted transition into the target. A machine any other writer moves is refused by name, for example the purchase and sales order lifecycles.
- Occurrence (0075): `record_creation_occurrences` gains `kind` and both states. The per-command key becomes (command, kind, type, company, record) (B1). The definer `record_transitions` is called by the generic transition writer after its UPDATE. It passes the company that UPDATE returned (B2), and the stored row in that company must be in the target state, exactly one row. The from-state is the compiled constant pinned in that UPDATE's WHERE (B3).
- Definitions gain `to_state` and `from_state`, and the shape CHECK covers three arms. The digest and the approval binding append states only when present. A recordCreated definition keeps its exact digest and binding bytes (B4, pinned by two tests).
- The claim page stays keyed by type. The consumer matches kind and states and resolves the rest INELIGIBLE. The capture is unchanged (type-keyed). The page and scope definers are dropped, recreated and re-granted, with no PUBLIC execute (B5).
- The trigger scope that loadRun, the approval worklist and staff Retry all re-derive through also matches the occurrence's kind and states with the run's definition, in one place (B7).
- Every floor gate (compiler, release verification, serving) reads one per-member rung table (B6). The TS sites widened: `workflowTriggerSource`, the consumer's definitions and match, loadRun's event and `runTrigger`, admission storage and re-check, the SDK event type, the fixture schema and match, and the Customize workflow list label.
- B8: `test/architecture/record-state-writers.test.ts` lists every managed-table UPDATE with the machines it moves. It fails closed on an unlisted writer and on a listed machine that admission would admit. It checks that only the generic writer names moves, and that no compiled caller-writable input contract admits a machine state field.
- Rule 12: drafter lines are generated from the member table, plus the per-type states of admissible machines, computed by the compiler's own rule (labels quoted as data). Evals RT01-RT03 cover field service, a clinic referral that asks approval, and a lease with a hostile state label. The scorer checks member, record type, target state and from-state.

## Test it yourself

| Slice | Try it | Expected observation |
| --- | --- | --- |
| 1 | `node --import tsx --test test/unit/workflow-triggers.test.ts test/architecture/record-state-writers.test.ts`, then (PostgreSQL) `node --import tsx --test test/postgres/workflow-record-transitioned.test.ts`. | The unit and census tests pass. In the journey, two inspections fail in two companies of one tenant and start exactly two runs, and each creates a Repair linked to its inspection in that inspection's company. A pass, a fail from In progress, the creations, and a fail before activation start nothing. |

## Discriminating proofs (rule 8)

The controls are in [`WORKFLOW-3-s1.expected-red.json`](../../../test/evidence/WORKFLOW-3-s1.expected-red.json), 20 entries, one per check:
- the writer call, and the definer's stored-state, company and governed-write checks;
- the per-command key with kind;
- the created digest bytes and the created binding keys;
- the recreated definer's PUBLIC revoke;
- the scope's definition match;
- the consumer's kind/state match, from-state filter and INELIGIBLE resolution;
- the capture covering moves;
- the three admission checks;
- the member's own rung;
- the verification and serving floor gates;
- the census on an unlisted writer.

Not re-proved, because unchanged by this slice: the occurrence start-key index and the seal (0070, WORKFLOW-2's reds).

## Rule 17

(a) The most general form: a committed fact about a record, named by its governed writer, starts runs keyed by occurrence. Creation and every move of a declared machine are two kinds of one source.

(b) It is used unchanged by any tenant lifecycle: field-service inspections and jobs, clinic referrals and appointments, rental agreements, property leases, distributor returns. The created and transitioned kinds share one page, dispositions, capture, start key, scope, loop rules and gateway link rule.

(c) Deliberately narrower:
- Machines moved by the four capability executors are refused. Having those executors name their moves is the owner's call.
- Unresolved occurrences of unsubscribed types are never pruned; this is listed in FIRST-TENANT-OWED.
- The booking engine's commitment states are engine facts, not record machines, and need their own member.

## Rule 13 / 21(c)

Rung 55 (assigned at TRAIN-Y; provisional 54). No preceding-binary proof was built; a FIRST-TENANT-OWED row was added.

**Slice 1b · engineFactChanged (Booking commitment states), BUILD 2026-11-28.** Critical (migration, a definer in a capability writer, grant SQL; rule 24). Design: `notes/WORKFLOW-3-s1b` design note; Mythos design read APPROVE WITH AMENDMENTS E1-E9. Migrations 0077 (generic) and 0078 (Booking) kept at TRAIN-AC (main's highest was 0076); rung 58, assigned at TRAIN-AC (provisional 57; TRAIN-AB's billing pricing took 57). E9 resolved: the owner approved on 2026-11-28 that Booking's history writers (booking_record_change, booking_record_kit) emit commitment-state engine facts (migration 0078); ADR-0073's as-built amendment records it.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46172213632 (on f5f25c0c3; later commits are test-only: the journey became a subtest so every control is measured). Controls 9/9 green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46175176145 (on 4de5727f9).

## What slice 1b adds

- E1 (s1 review findings 1-2, test-only): the state-writer census counts managed-table upserts, matches case-insensitively, scans `apps/`, lists `goods-receipt.ts`, and derives each writer's machines from its state-field literals (settlement's family template expanded; any other template reds).
- Member `{kind: 'engineFactChanged', triggerVersion: 'v1', factId, recordTypeId, toValueId, fromValueId?}`; event `TriggerEvent` with `factId`, `subjectId`, `fromValueId`, `toValueId`; fact, type and value are literals.
- Engine-owned declarations (`engine-facts.ts` registry; Booking's provider in `booking.ts`), derived from the release's own Booking bindings: no catalog byte changes.
- Admission: the owner type passes the record-type rule; the fact is declared on it; both values are declared; a declared move connects them; a value any timer enters is refused (E3).
- 0077: kind `engineFact`, fact/subject/revision/invocation columns, the source-shape CHECK (writer columns stay NOT NULL for created and transitioned), the deferred invocation FK, the (fact, subject, revision) key, `engine_facts` (no runtime grant), definitions `fact_id` with the third CHECK arm, digest and binding appended only when present (E6), and page and scope invocation arms with kind by event type (E4/E5).
- 0078: Booking's `booking_record_change` and `booking_record_kit` call `booking_emit_state_fact` after each history row; tenant, environment and company come from the commitment and owner cursor, and the owner table from the handed release's storage target (E2).
- Consumer, run event, `runTrigger`, admission storage, the Customize label and drafter line switch on event type and fact ID (E4).

## Test it yourself

| Slice | Try it | Expected observation |
| --- | --- | --- |
| 1b | `node --import tsx --test test/unit/workflow-triggers.test.ts test/architecture/record-state-writers.test.ts`, then (PostgreSQL) `node --import tsx --test test/postgres/workflow-engine-fact.test.ts`. | A rental agreement (sales order) in each of two companies holds and confirms a booking: exactly two runs, each creating a Prep task linked to its agreement in that agreement's company. A hold, a cancel, a replayed confirm and a confirm before activation start nothing. The timer sweep, run with no tenant scope, expires holds in both companies and names each change. |

## Discriminating proofs (rule 24.4)

Nine controls in [`WORKFLOW-3-s1b.expected-red.json`](../../../test/evidence/WORKFLOW-3-s1b.expected-red.json): the history writer's emit, the receipt seal, the revision key, the engine-row scope under the sweep (E2), the missing runtime grant, the page's invocation arm, the scope's and the consumer's kind by event type (E4), and the timer-value refusal (E3).

## Named, not fixed (E7)

- Imports insert a confirmed or in-use commitment and name nothing (a create is not a change).
- The Booking actor carries no cause, so self-cause and depth do not apply to facts (FIRST-TENANT-OWED).
- Deploy the worker with or before 0077; occurrence pruning (FIRST-TENANT-OWED).
- No eval base can serve a Booking binding, so the positive member eval is a dated exception; EF01 scores "unsupported" on a base with no fact.
- Mythos review (MERGE): findings 1-3 fixed (every DO UPDATE is counted or listed; a read-only writer's write statements carry no literal state field, a state column passed through a variable is still only the reason's word; the drafter says a created subject starts nothing).
- The prep-task check is scoped to the journey's two companies: the full run showed prep-task creations in two companies the journey never creates, which the Customize verification appears to write (s1's suites filter by record ID for the same reason). Not traced to its writer.
- TRAIN-Z: a recordTransitioned workflow on an open item's machine is refused at compile (unit test), backing the census's read-only classification of the open-item executor.
