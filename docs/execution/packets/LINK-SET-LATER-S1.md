# LINK-SET-LATER-S1 — link a record to another after it was created, always confirmed by a person

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48529092272

Full mode, tier Critical (AGENTS §4: a link set on an existing record can touch approvals and signed documents). Base
`origin/main` `37f50ee37`; branch `packet/LINK-SET-LATER-S1` (design branch `packet/LINK-SET-LATER-DESIGN` `8ced13c90` merged in
first: note, ADR-0052 §4 amendment, three reviews). No migration (S2 owns the open-link count). Operation reader rung 106
(`SET_RELATION_OPERATION_READER`, operation ladder). Shard **76** (75 taken by BOOKING-START-GUARD-1). Stops: none.

**For a shop owner:** you can link this order to that site after it was created. A person always confirms the change. A signed,
posted or approved record refuses with a sentence ("This record can't be changed in its current state." / "Changes to this record
need approval right now, and links can't be sent for approval yet."), and so does a customer you can't see or one that is archived
("That record isn't available for this link."). Every change is in the record's history: old link, new link, who, when.
S1 is the engine only: no screen offers it yet (S4), and Customize does not create the action yet (S3).

## Claims
1. New effect `setRelationEffect` (`recordId`, `expectedRevision`, `target`; null clears): language, compiler projection (exactly
   those three closed keys), gateway catalog parser and the interpreter (`prepareLinkSet`, `setRecordLink`). ADR-0052's "update
   effects carry no relations" is unchanged.
2. Always a person (C18, R2): the compiler refuses confirmation `none` (`COMPILER_SET_RELATION_CONFIRMATION_REQUIRED`); the
   gateway refuses a catalog that lowers it or widens the input; with no grant every channel (UI, AGENT, WORKFLOW, IMPORT, API) is
   refused (P). B2: the assistant classes a set "needs your OK" whatever its catalog says (`risk.ts`); every grant-minting door is
   pinned by file in a unit test (below).
3. Only one optional, active, ordinary link of the operation's own, non-line type (C5, A9 at compile:
   `COMPILER_SET_RELATION_UNSUPPORTED`); a required link is refused again at run time.
4. One refusal, byte-identical, for an unknown, another company's, an archived or an unreadable target (C1, C2, C11, A5); B4 (i):
   an archived target is refused for **every** link, also a `retainReference` one where create accepts it. The read grant is the
   target get's own (query boundary, get permission, company read scope) at the write's policy epoch.
5. Read at run time from the type's ACTIVE update operations in the pinned release (A6, B1): the change-approval gate (C8), their
   precondition and the set operation's own (C21, B1: lifecycle and "only while Draft" added after the set operation still bind),
   and their validation rules that read through the link, checked against the NEW target (C12). No active update operation: refused.
6. Pinned company (A3, C17): the gateway honours the entry's record company for a set when the entry names one (digested);
   the owner row is locked and the UPDATE carries the stored owner's company and the expected revision (C4). Self-link (C16).
7. One audit row per set (`auditFieldId(relationId)`, old and new target, INTERNAL; C3); a replay writes none (C7, trust receipt).
8. B3 (S1 line): `target` is a required key: the gateway refuses a call without it, and the writer refuses it again; never a clear.

## Decisions (one line each)
- Refusal sentences carry no type name in S1 (`LINK_SET_REFUSALS`); S4's page names the type and maps the engine texts a person
  can still meet (stale revision, record not found; review W3). Codes `MODULE_LINK_SET_*`.
- Review N2 taken here: only not-found/archived become the plain refusal; a policy fault is `MODULE_LINK_SET_POLICY_UNAVAILABLE`.
- Linked steps (`effect.linkedSteps[].relationId`) are untouched; S1 has no collector, so nothing emits a set operation (S2/S3).
- A set inside a change-approval state refuses (no staging of links), per P1; a parent-header approval refuses fail-closed.
- Audit-id collision between a relation and a field of one type is impossible by construction (`relation.` vs `field.` segment,
  hash past 120 characters); no apply check added (note §7.3).
- The release verifier mints grants with no person, but only on records it creates in verification and only for operations an
  assertion or formula probe names; a set operation is named by neither (read, `release-verification-service.ts:3608-3660`).
- B3's remainder (which doors may carry a set before they show the signing-link sentence) is OWED, ruled before S3 (note §8).

## Controls (`test/evidence/LINK-SET-LATER-S1.expected-red.json`, 20)
Unit (6, reproduced locally, all `MUTATION_RED`): `lsl-c18-compile`, `-c18-catalog`, `-c5-required`, `-c6-rung`, `-b3-writer`,
`-b2-risk`. PostgreSQL (14): `lsl-c1-lookup`, `-c2-company`, `-b4-archived`, `-c3-audit`, `-c4-revision`, `-c8-approval`,
`-b1-update-precondition`, `-c11-read-grant`, `-c12-validation`, `-c12-new-target`, `-c16-self`, `-c17-predicate`, `-a3-pin`,
`-b3-gateway`. Removed refusals die on node's "Missing expected rejection/exception: <claim>".
Evidence run (20/20 at `5bded9cd1`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48262390943. Not built: C7
(the trust service's receipt, unchanged), C9/C10/C13-C15, C19, C20, C22, C23 (S2-S4 by the note).

## Gates
- Red first: on `origin/main` the fixture is refused by the language (`CANON_KIND_UNSUPPORTED`) and the unit file cannot load.
- Local (Node 22.22.2): typecheck, build typecheck, eslint, prettier clean; `test:unit` 1337/1337; PostgreSQL file on shard 76 in CI.
- Full CI: line 4, at `5bded9cd1` (`origin/main` `03a2edd9c` merged; main's new 105 is a surface rung, `renumber-rungs` moved nothing).

## Test it yourself
1. `node --import tsx --test test/unit/link-set-later.test.ts` (7 tests, about a minute).
2. With Docker: `node --import tsx --test test/postgres/link-set-later.test.ts` (11 scenes, ~8 min): a Site gets, changes and clears its
   Billing account; one history row each; Approved and Posted Sites refuse; foreign, archived and unknown accounts read the same.

## Review (`reviews/LINK-SET-LATER-S1-review.md`, MERGE)
Taken in S1: N2, W1, W4-W6. Two controls fixed after the first evidence run: C11 now runs on a link no rule reads ("Owner
account"; on Billing account the rule refused first), C17 clears (on a set the foreign key refused the other row first).

## Filed
- B3 remainder: rule the doors (assistant plan card, generic confirmation page) before S3 emits any set operation.
- S2: N1 (a set to the same target still writes and bumps the revision), N3 (require the pin on company-owned types), N4
  (deterministic target get query). Before S3: G1-G8 (per-door grant controls, approval-only and own-precondition scenes,
  no-edit, run-time required/archived-record tests, company leg of the read grant, single-company actor, compile controls).

## Integration
Critical review = MERGE (`reviews/LINK-SET-LATER-S1-review.md`; N1-N4 deferred to S2). `origin/main` merged again (work-log lane, shard 71): shard 75 kept for the guard lane, the link-set file moved to shard 76 after #228, the set-relation operation rung renumbered 105 -> 106 by `renumber-rungs`, `test:unit` and the reachability lists re-derived. Merged again after #225 (LIST-SEARCH-1, shard 70) and #232: shard lists only. Full CI green on that head (line 4).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LINK-SET-LATER-S1","base":"03a2edd9c2172cc3bd38946db11b0b3346cd19ad","head":"5bded9cd1af4121aa77cb32b46a37fed0cf6e418","changedPaths":[".github/workflows/ci.yml","docs/decisions/ADR-0052-the-relation-input-reaches-the-form.md","docs/design-notes/LINK-SET-LATER.md","docs/execution/packets/LINK-SET-LATER-DESIGN.md","docs/execution/packets/LINK-SET-LATER-S1.md","docs/execution/reviews/LINK-SET-LATER-S1-review.md","docs/execution/reviews/LINK-SET-LATER-design-confirm.md","docs/execution/reviews/LINK-SET-LATER-design-confirm2.md","docs/execution/reviews/LINK-SET-LATER-design-read.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/conformance.ts","packages/compiler/src/diagnostics.ts","packages/compiler/src/projections.ts","packages/operations-agent/src/risk.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/record-state-writers.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/LINK-SET-LATER-S1.expected-red.json","test/helpers/link-set-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/link-set-later.test.ts","test/unit/link-set-later.test.ts"],"symbols":[{"path":"packages/canonical-model/src/link-set.ts","name":"declaresSetRelation"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"prepareLinkSet"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"setRecordLink"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"linkSetBindings"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"LINK_SET_REFUSALS"}]}
```
