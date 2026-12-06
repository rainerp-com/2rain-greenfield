# LINK-SET-LATER-DESIGN

Status: AMENDED

- **Branch:** `packet/LINK-SET-LATER-DESIGN` = `origin/main` (`79fdcdac3`) + `origin/packet/CUSTOMIZE-LINK-LATER` (PR #205). Design only: no product code, no migration, not Critical. No PR.
- **Deliverable:** `docs/design-notes/LINK-SET-LATER.md` (every claim about existing code cited file:line, checked against this tree).
- **Question:** how to set, change or clear an optional link on an existing record, generically, for any tenant record type.
- **Finding 1:** links are create-only by declaration (ADR-0052 §4; `semantic-operation-gateway.ts:2671`, `:2712`; `updateRecord` `module-runtime-interpreter.ts:5959` touches only field columns). The design must amend that ADR, not slip past it.
- **Design:** one new effect `setRelationEffect` per optional link (inputs: record, expected revision, target-or-null), writer re-uses `requireRelationTarget` (`:5861`) with the record's stored company (`readRecordCompany` `:3982`), audits old and new via the existing change path (`:12953`, `:13002`).
- **Who:** default is the type's update grant; a business may add a role, a confirmation or a second-person approval. Each business decides; the platform ships choices, not policy.
- **Dependents:** re-read where the thing reads at use (sign links `0127_customer_link_decisions.sql:77`, lists, bookings); refuse while in flight (open sign invitation, active booking rule, posted document). Billing needs a *required* link (`compiler/src/billing.ts:344-361`), so a later optional link cannot be bound: no stale case.
- **Excluded:** required links (stay create-only), line-table links (CUSTOMIZE-LINK-LATER refuses them).
- **Reader rung:** provisional 95 on the operation ladder (highest 44, `booking.ts:61`); renumber script settles it. Releases without the effect stay byte-identical.
- **Slices:** S1 writer+audit; S2 Customize member and options; S3 record-page picker and history; S4 derived in-flight guards; S5 drafter and eval. Detail and seven expected-red controls in the note §5-§6.
- **One-way doors (owner):** (1) new effect kind rather than widening update — recommend new; (2) rung 95; (3) audit id = `auditFieldId(relationId)`; (4) default grant = update grant; (5) defer required-link re-pointing; (6) refuse, not auto-withdraw, an open sign link; (7) dated ADR-0052 §4 amendment before S1.
- **Test it yourself:** none yet (design). After S3: open an old Site, pick Billing contact, see it in history; change it; try another company's customer and read the refusal.
- **Owed:** drafter live-eval re-baseline, bulk set on import, who-changed-a-link report.
- **Amended:** folds `docs/execution/reviews/LINK-SET-LATER-design-read.md` (P1-P9, W1-W8); closures in note §9; slices reordered (guards before emission).
