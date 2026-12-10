# LINK-SET-LATER-S2 — the system knows what depends on a link, and counts the customer links a change would stop

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48452061918

Full mode, tier Critical (platform migration 0138, `db/migrations/**`). Base: PR #230 (S1) not merged at start, so
`origin/packet/LINK-SET-LATER-S1` with `origin/main` (#228) merged in (`1f06352b`): S1's suite moved 75 -> 76 (75 is
BOOKING-START-GUARD-1), and S1's `test/unit/link-set-later.test.ts` restored to the unit reachability list. Migration
**0138**, PG shard **77**. No reader rung (no new effect kind). No set operation is emitted from Customize (S3). Stops: none.

**For a shop owner:** nothing new on screen yet. Under the hood the system can now tell, for any link, whether changing it
later is safe (a page or a list reads it), needs a person to confirm (a customer link would stop working), or must never
be offered (custody, conversions, bookings, posted invoices). And it can say "1 open customer link for this record stops
working if you change this" to the person about to change it, even if they may not send customer links themselves.

## Claims
1. Structural collector (A2, note §4): `collectLinkReferencePaths` walks the whole normalized definition and records every
   member whose VALUE is the relation id, by generalized path; `classifyLinkDependents` looks each path up in the closed
   `LINK_DEPENDENT_REGISTRY` (emit / confirm / never, each with a reason). Unknown path = `unclassified` = no set operation
   (C9, C10, C20). Precedence never > unclassified > confirm > emit. `linkSetMayBeEmitted` is what S3 consumes.
2. Custody, conversions, booking eligibility, document posting lines, open items and their settlements are `never` (C23, R3).
3. A1b: a link on a record type that has a customer link is at least `confirm`, not only the contact link.
4. W5: a generated record's back link and line structure are `never` (system-written); a gathering (`bill`) target is not
   in the language yet and lands `unclassified` until its lander registers its keys.
5. Architecture ratchet: every key of the language whose name says "relation" is a segment of a registered path or
   acknowledged; a new relation-bearing key fails `test/architecture/link-set-dependents.test.ts` until classified.
6. Migration 0138: `platform.contact_open_link_count(company, entity, record, relation)` — NON-LOCKING (no row or
   advisory lock; a held decide lock order does not block it), SECURITY DEFINER, EXECUTE to `north_star_runtime` only,
   independent of the issue permission (C13), gated on a live membership in the record's company. It counts live grants
   (active release and fence, realm and account generation, not revoked, not expired) that
   `platform.contact_link_stops_on_set` says a set would stop: the definition's contact link always; any purpose other than
   view / submit-files on EVERY set (decide re-checks the revision; sign and future purposes counted, over-telling is safe) (C19).
7. `DocumentGateway.linkSetDisclosure(view, target, setOperationId)`: the count and the sentence, gated on the set
   operation's own permission and the record read; no customer link on the type means 0 and no sentence.
8. Review N1: a set to the stored value (or clearing an empty link) is refused `MODULE_LINK_SET_UNCHANGED`, after the
   target checks; no write, no revision bump, no audit row, so no customer decide link dies for nothing.
9. Review N2: the read-grant check no longer wraps faults (S1's `MODULE_LINK_SET_POLICY_UNAVAILABLE` catch-all is gone; a
   policy-store fault or deadlock propagates by name and aborts the write); the precondition catch keeps only
   `MODULE_OPERATION_PRECONDITION_REFUSED` as "can't be changed in its current state".
10. Review N3: on a company-owned type a set whose entry names no company is refused `MODULE_LINK_SET_COMPANY_REQUIRED`.
11. Review N4: the target read grant is decided over EVERY active get of the target type, in id order; all must allow.

## Decisions (one line each)
- The collector walks the normalized definition (the release's declaration), not each compiled projection: one JSON,
  stable paths, and every compiled reference derives from a declared one.
- Workflows, linked steps and progress allocations other than the registered keys are left unclassified (deny) until S3.
- Expiry in the count compares with `clock_timestamp()`, not `staff_observed_time()` (that takes an advisory lock); a
  backward wall-clock step can over-count an expiring link by seconds, which only over-tells.
- A grant whose contact already differs is still counted (it works again if the link is changed back within 24 h).
- N1 is a named refusal, not a silent success: a person who confirmed a change learns nothing was changed.
- The TS disclosure is exercised without a customer link (S1 world) and the count end to end on a real issued link
  (shard 77); the two meet on the record page in S4, where a set operation and a customer link share one release.

## Controls (`test/evidence/LINK-SET-LATER-S2.expected-red.json`, 10)
Unit: `lsl2-c9-collector`, `-c10-emit`, `-c23-never`, `-a1b-confirm`; architecture: `-a2-closed`. PostgreSQL (shard 76):
`-n1-unchanged`, `-n3-company`, `-g5-archived`; (shard 77, migration-targeted): `-c13-issue`, `-c19-decide`.
Evidence run (11/11 red under mutation, with S1's `lsl-c4-revision` whose setup changed): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48449314766

## S1 review gaps
Closed here: G5 (archived record at run time), G7 (entry naming no company; N3). Owed before S3: G1 (per-door grant
controls), G2 (approval-only scene), G3 (own precondition scene), G4 (no active update), G5-required (run-time required
refusal: the fixture has no set op on a required link), G6 (company leg of the read grant), G7 single-company actor, G8
(compile controls for line table, retired link, other type, tier o1, three-inputs).

## Gates
- Local (Node 22.22.2): typecheck, build typecheck, eslint, prettier; unit `link-set-dependents` 7/7, `link-set-later` 7/7;
  PostgreSQL `link-set-open-links` 5/5 (about 4 min), `link-set-later` 15/15; `test:unit` 1402/1402; schema check PASS.
- Schema snapshot regenerated locally on a C-collation cluster (the CI artifact host is not reachable from this lane);
  the diff is the two new functions only, and `check:schema` passes on it in full CI.
- Full CI: line 4, at `7069fb0eb` (first run red on the hard-coded shard list in `test-lock-observability`; fixed).

## Test it yourself
1. `node --import tsx --test test/unit/link-set-dependents.test.ts` (seconds): custody links are never offered; a new
   unknown key blocks a link; every link on a type with a customer link needs a confirm.
2. With Docker: `node --import tsx --test test/postgres/link-set-open-links.test.ts` (~5 min): one issued link is counted,
   without the issue permission and without waiting on locks.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LINK-SET-LATER-S2","base":"1f06352b8033b67432e5c024d90631d2f2024107","head":"7069fb0eb76695266574f672eeb211a00c4ba07d","changedPaths":[".github/workflows/ci.yml","db/migrations/0138_link_set_open_customer_links.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/postgres-provider/src/document-attachments.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/document-gateway.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/link-set-dependents.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/LINK-SET-LATER-S2.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/link-set-later.test.ts","test/postgres/link-set-open-links.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"LINK_DEPENDENT_REGISTRY"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"collectLinkReferencePaths"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"classifyLinkDependents"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"linkSetMayBeEmitted"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"linkSetOpenLinksSentence"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"prepareLinkSet"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"LINK_SET_REFUSALS"}]}
```
