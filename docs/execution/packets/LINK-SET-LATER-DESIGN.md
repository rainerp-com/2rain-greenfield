# LINK-SET-LATER-DESIGN

Status: AMENDED 2

- **Branch:** `packet/LINK-SET-LATER-DESIGN` = `origin/main` (`5cae85a40`, #205 merged) + this packet's docs. Design only: no product code, no migration, not Critical (AGENTS.md §4; no Critical pathspec touched). No PR.
- **Tier:** docs only, so no Critical read is owed by this packet. S2's migration (`db/migrations/**`) is Critical; the read follows the §4 rule, not this record.
- **Deliverable:** `docs/design-notes/LINK-SET-LATER.md` (every claim cited file:line, re-verified on main `5cae85a40`); closures §9; ADR-0052 §4 amended (dated 2026-12-06).
- **Question:** how to set, change or clear an optional link on an existing record, generically, for any tenant record type.
- **Finding 1:** links are create-only by declaration (ADR-0052 §4; `semantic-operation-gateway.ts:2672-2679`, `:2712-2714`; `updateRecord` `module-runtime-interpreter.ts:5959` touches only field columns). The design amends that ADR, not slips past it.
- **Design:** one new effect `setRelationEffect` per optional link (inputs: record, expected revision, target-or-null); the writer maps archived, unknown, other-company and no-grant to one failure, uses the record's stored company (`readRecordCompany` `:3982`, pinned mode) and audits old and new (`:12953`, `:13002`).
- **Who:** default is the type's update grant; a business may add a role and a business condition. **Every set is compiled `humanRequired`** (schema-enforced from S1; Customize and the drafter cannot lower it): in v1 no workflow, import or AI sets a link without a person confirming.
- **Dependents:** classes are emit (re-reads), confirm (open customer sign links; the count and sentence run for every set on a record type with a customer link) and never emitted (custody, conversions, bookings, system-written, unclassified, line tables, built-in types). Structural collector (A2). The set operation carries the update operation's precondition (A4); approval and validation rules are read at run time from the active update operation (A6).
- **Reader rung:** S1 claims the operation-ladder rung, provisional 95 (highest 44, `booking.ts:61`); renumber script settles it. Releases without the effect stay byte-identical.
- **Slices:** S1 writer, refusals, schema-enforced confirm, `issueConfirmationGrant` caller proof (PG shard 60 if no shard under 480 s has room; main has 58 and 59); S2 structural registry and open-link count (migration); S3 Customize emission; S4 record-page picker; S5 drafter and eval. Controls C1-C24 in the note §6.
- **Orchestrator rulings (not owner decisions):** R1 ADR-0052 amendment accepted and written; R2 always `humanRequired`; R3 custody/conversion links never emitted, structural collector; R4 S3 refuses line-table links. Also: new effect kind rather than widening update; rung 95; audit id = `auditFieldId(relationId)`; default grant = update grant; required-link re-pointing deferred.
- **Test it yourself:** none yet (design). After S4: open an old Site, pick Billing contact, confirm the open-link sentence, see it in history; try another company's customer and read the one refusal.
- **Owed:** drafter live-eval re-baseline, bulk set on import (blocked by `humanRequired`), who-changed-a-link report, line-table links, built-in types, create-time read grant.
- **Amended:** round 1 folded `reviews/LINK-SET-LATER-design-read.md` (P1-P9, W1-W8). Round 2 folds `reviews/LINK-SET-LATER-design-confirm.md` (A1-A9) with R1-R4; closures in note §9.
