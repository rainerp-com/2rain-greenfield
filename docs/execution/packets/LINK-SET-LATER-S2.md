# LINK-SET-LATER-S2 — the system knows what depends on a link, and counts the customer links a change would stop

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48546469815

Full mode, tier Critical (migration 0138). Base: #230 (S1) unmerged, so S1's tip with `origin/main` (#228) merged in
(`1f06352b`): S1's suite moved 75 -> 76 (75 is BOOKING-START-GUARD-1); S1's unit file restored to the reachability list.
Migration **0138**, PG shard **77**. No reader rung (no new effect kind). Customize emits no set operation (S3). Stops: none.

**For a shop owner:** nothing new on screen yet. Under the hood the system can tell, for any link, whether changing it
later is safe, needs a person to confirm (a customer link would stop working), or must never be offered (custody,
conversions, bookings, posted invoices); and it can tell the person about to change it "1 open customer link for this
record stops working if you change this", even if they may not send customer links themselves.

## Claims
1. Structural collector (A2): `collectLinkReferencePaths` walks the normalized definition for every member whose VALUE is
   the relation id; `classifyLinkDependents` looks each generalized path up in the closed `LINK_DEPENDENT_REGISTRY`
   (emit / confirm / never, each with a reason). Unknown path = `unclassified` = no set operation (C9, C10, C20).
   never > unclassified > confirm > emit; `linkSetMayBeEmitted` is what S3 consumes.
2. Custody, conversions, booking eligibility, posting lines, open items and settlements are `never`, each entry alone (C23, G5).
3. A1b: every link on a record type that has a customer link is at least `confirm`. W5: a generated record's back link and
   line structure are `never`; a gathering (`bill`) target is not in the language and lands `unclassified`.
4. Architecture ratchet: a new relation-bearing key NAME in `schemas.ts` / `*-schema.ts` fails until classified (W2: a new
   key under an existing segment name, or in another file, is not seen there; run-time deny-by-default is the real guard).
5. Migration 0138: `platform.contact_open_link_count(company, entity, record, relation)`, VOLATILE, SECURITY DEFINER,
   EXECUTE to `north_star_runtime` only. The FUNCTION takes no row or advisory lock (G6). It is independent of the issue
   permission (C13) and needs a live membership in the record's company (G3: other company, other tenant: 0). Counts live
   grants (release and fence, realm and account generation, not revoked, not expired) that `contact_link_stops_on_set`
   says a set stops: the contact link's own always; decide, sign and any later purpose on EVERY set (C19).
6. `DocumentGateway.linkSetDisclosure(view, target, setOperationId)`: count and sentence, gated on the set operation's own
   permission and the record read. It reads the record under a share lock like any record read (W1, review P2).
7. N1: a set to the stored value (or clearing an empty link) is refused `MODULE_LINK_SET_UNCHANGED`; no write, no bump.
8. N2: no catch-all in the target read check (G1, structural); an unexecutable precondition keeps
   `MODULE_OPERATION_PRECONDITION_UNSUPPORTED` (G1, PostgreSQL); only a refused one reads as the record's state.
9. N3: on a company-owned type a set whose entry names no company is refused `MODULE_LINK_SET_COMPANY_REQUIRED`.
10. N4 + review P1: the target read is decided over every active RECORD get of the target type (no read model), in id
    order; a report get (trial balance) under another permission does not refuse the set (G2: Site -> Company).

## Decisions (one line each)
- The collector walks the normalized definition, not each compiled projection (assumed equivalent; not tested, G8).
- Workflows, linked steps, queries and billing bindings stay unclassified (deny) until S3 needs them.
- Expiry compares with `clock_timestamp()`, not `staff_observed_time()` (advisory lock); a clock step only over-counts.
- A grant whose contact already differs is still counted (it works again if the link is changed back within 24 h).
- N1 is a named refusal, not a silent success: a person who confirmed a change learns nothing was changed.

## Controls (`test/evidence/LINK-SET-LATER-S2.expected-red.json`, 18)
Unit: `lsl2-c9-collector`, `-c10-emit`, `-c23-never`, `-a1b-confirm`, `-g5-booking`, `-w5-backlink`; architecture:
`-a2-closed`, `-g1-catchall`. PostgreSQL shard 76: `-n1-unchanged`, `-n3-company`, `-g5-archived`, `-g1-precondition`,
`-p1-record-get`; shard 77 (migration-targeted): `-c13-issue`, `-c19-decide`, `-g3-company`, `-g3-expired`, `-g6-lock`.
Round 0 evidence (11/11): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48449314766. Round 1 (18/18):
https://github.com/rainerp-com/2rain-greenfield/actions/runs/48461754011; S1's 20 on the changed fixture: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48461756909

## Review (`reviews/LINK-SET-LATER-S2-review.md`, FIX 1)
Taken: P1, P3, G1, G2, G3, G5, G6, W1-W4, W7. Owed before S3 emits: G4 (structural ratchet; object-key and substring cases),
G7 (a real decide grant end to end; the disclosure's query branch, with S4), G8 (normalized vs compiled walk).
S1 gaps still owed before S3: G1-G4, G5-required, G6, G7 single-company actor, G8 (S1 review numbering).

## Gates
- Local (Node 22.22.2): typecheck, build typecheck, eslint, prettier; `test:unit` 1402/1402 (round 0); unit
  `link-set-dependents` 8/8; PostgreSQL `link-set-open-links` 5/5, `link-set-later` 17/17.
- Schema snapshot regenerated locally on a C-collation cluster (the CI artifact host is not reachable from this lane).
- Full CI: line 4, at `314ce22d8` (main merged after #225, #232; `f116a37eb` green in run 48482242938) (round 0 green at `7069fb0eb`, run 48452061918). PR run 48463895669 was red once on
  shard 75 (booking-start-guard, a pooled connection killed by the world's DROP DATABASE WITH (FORCE)); it passed on re-run.

## Test it yourself
1. `node --import tsx --test test/unit/link-set-dependents.test.ts` (seconds): custody links are never offered; a new
   unknown key blocks a link; every link on a type with a customer link needs a confirm.
2. With Docker: `node --import tsx --test test/postgres/link-set-open-links.test.ts` (~5 min): one issued link is counted,
   without the issue permission and without waiting on locks; another company sees nothing.

## Filed
- S3: line-table links stay refused (A9) — the progress entries' `emit` and the count (decide checks line revisions too) rely on it (W6, review 2).
- S4: the generic confirmation page issues no company, so a set bound there answers N3's sentence; align note §3.5 wording (W5).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LINK-SET-LATER-S2","base":"1f06352b8033b67432e5c024d90631d2f2024107","head":"f116a37eb7e57ffe3250a5f34c001bef33574b53","changedPaths":[".github/workflows/ci.yml","db/migrations/0140_link_set_open_customer_links.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/postgres-provider/src/document-attachments.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/document-gateway.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/link-set-dependents.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/LINK-SET-LATER-S2.expected-red.json","test/helpers/link-set-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/link-set-later.test.ts","test/postgres/link-set-open-links.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"LINK_DEPENDENT_REGISTRY"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"collectLinkReferencePaths"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"classifyLinkDependents"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"linkSetMayBeEmitted"},{"path":"packages/canonical-model/src/link-set-dependents.ts","name":"linkSetOpenLinksSentence"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"prepareLinkSet"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"LINK_SET_REFUSALS"}]}
```
