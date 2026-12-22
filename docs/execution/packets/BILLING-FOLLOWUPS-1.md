# BILLING-FOLLOWUPS-1 — a rolled-back fee no longer stops time; the same work is never billed under two plans; quantities refused in words

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILLING-FOLLOWUPS-1` from `packet/BATCH-251L` `cacd284d7`. `packet/BATCH-251L` `12b491d25` is merged in. Money: Critical. No migration, no new permission or grant, no reader rung, no new setting. Stops: none.

## What exists, what was missing, what is built
- Exists: one Generate drafts every plan bound to a record type; what was billed ("coverage") is kept per record and plan ID (0082). `chargesBilledAgain` had no predecessor: Generate refused on ANY live charge of a plan it does not draft, and never compared a plan it does draft with its neighbours.
- **N2, real on the base.** Time and a fee billed, the fee rule rolled back, two more days agreed: refused `billing.coverageUnknown`, for time that nobody had billed.
- **N3, real on the base.** Quantity zero: "semantic operation execution failed".
- **N5, found by the search, SILENT on the base.** A weekly time plan bills a week, 210.00, issued. It is rolled back. Its plan ID is used again for a monthly fee, beside another weekly time plan. The ID counts as known and its monthly review is not due, so nothing compared the old week: Generate drafted a second 210.00.
- Built, one rule for both: every live charge of the record, under whatever plan, is compared with every OTHER plan the Generate drafts, by the rule binding already uses (`billedTwiceProblem`): time beside time, the same meter, a fee with the same component ID. Only such a clash refuses, and the case below.

## Review round 1 (REVISE at `c2a751aa0`): what it found, what changed
- **B1, silent, NEW with the first round.** A daily price rolled back and a flat weekly one bound (or the reverse) share no component, so an invoiced week was drafted again: 180.00 beside 210.00. Ruled: refuse. `periodBilledBefore` compares each new period charge (time, recurring fee) with every live period charge of a plan that is gone; days in common refuse `billing.coverageUnknown`, whatever the kind. The sentence names the amount, the days, both plans, and the ways out: void that invoice, or put the earlier rules back. PostgreSQL, both directions and the void: `billing-price-kind-replaced` (the double charge itself is shown by its control, which goes red without the check).
- A one-off fee stays allowed, as ruled. "New plan" is read per charge, not per plan: a charge may go on only where the same component already holds a live charge for some of those days, so it stood beside the old one. "This plan has charged the record" would let a plan with a one-off fee bill the old week later.
- **Join with BATCH-251L.** `chargesBilledAgain`, `unaccountedLines` and `periodBilledBefore` are all kept; the old check at the head of `review` is not brought back. One comment above `draftedPlans` states all three. 251L's case with time beside the re-used ID now gets this packet's sentence; its amounts are unchanged. "Put the earlier billing rules back" is added to 251L's sentence.
- **Each control has a case only its own check catches:** `bf1-reused-plan-id-billed-twice`: a one-off fee's plan ID and component ID used again for time. `b251l-dropped-component-refused`: a flat weekly price beside the re-used ID.
- Design note 5.3, BATCH-251L, BILLING-MANY-1 and the comment on `unaccountedLines` corrected: a component ID re-used for another kind of charge is now recognised from the old charge itself.
- **B2.** Controls and gates below are real results.

## How it decides (what a reader should attack)
- What a charge billed is read from its own stored `occurrence` (`["time",..]`, `["fee",..]`, `["serviceStart"]`, `["serviceEnd"]`, `["meter",..]`, `["pct", base]`), written once by the calculation and immutable (0082). Not from the plan, which may be gone or changed. An unknown occurrence counts as a clash.
- The meter stream is not in the occurrence. It is read from the charge's plan while that plan is drafted; if the plan is gone, any meter clashes. So a rolled-back meter rule still stops another METER plan (in words), never time or fees. Likewise a percentage of a fee whose plan is gone clashes with any percentage of a fee.
- Old charges are read with the existing `platform.billing_coverage_state`, inside the same transaction, after the locks. Nobody can add charges under a plan the live release does not draft (the write fence is held).
- **Held-back draft.** A draft that still carries a charge of a plan that is gone takes no new line. Once the record changes, that charge can no longer be issued (`openItem.lineSourceChanged`) and it would hold the whole draft. Stale time on it moves to a new draft.
- **The rolled-back fee itself.** Issued: it stays issued. On an unchanged draft: it can still be issued with that draft. On a draft whose record changed: it stays there, visible, and issuing refuses; binding the fee again re-drafts it once.
- The refusal names the old plan and the plan that would bill again, and both ways out: void that invoice, or put the earlier billing rules back.
- N3: `billingAnswer` words the calculation's own refusals about a person's record, at the one place the quote and Generate share, for one binding or several: zero, negative or over-precise quantity; hand-overs with different quantities or units; meter readings on more than one unit; readings that fall, clash or lie in the future; dates over ten years; prices of earlier plan terms. A coded error or any other failure passes unchanged.

## Controls (`test/evidence/BILLING-FOLLOWUPS-1.expected-red.json`)
Run red and restored in the sandbox after the join, 11 of 11:
- This packet: `bf1-other-kind-of-price-billed-twice` (new), `bf1-reused-plan-id-billed-twice` (re-pointed), `bf1-rolled-back-time-billed-twice`, `bf1-fee-twice-under-another-plan`, `bf1-fee-twice-after-new-go-live`, `bf1-time-on-held-back-draft`, `bf1-rolled-back-fee-stops-time`.
- Touched by the join: `b251l-dropped-component-refused` (re-pointed), `bm1-rolled-back-plan-known`, `bm1-quote-only-plan-known`, `bm1-coverage-read-before-lock`.

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16, zone data `zone-data/icu`)
- PostgreSQL, pass/fail: `billing-price-kind-replaced` 3/0, `billing-plan-id-reused` 3/0, `billing-binding-rollback` 11/0, `billing-fee-rolled-back` 8/0, `billing-many-bindings` 12/0, `billing-drafts` 8/0, `billing-binding-possession` 15/0, `billing-binding-button` 5/0, `billing-binding-interval` 4/0, `billing-supply-posting` 3/0, `billing-supply-tax` 5/0, `billing-many-possession` 1/0, `billing-terms-compiler` 14/0, `rental-invoice-journey` 5/0, `task-journal-labour` 1/0.
- Billing unit, integration and compiler files 194/0; typecheck; eslint and prettier on touched files; `regen-shared --check`; `pack-postgres-shards --check`; `expected-red validate`.
- Build typecheck. Architecture: every file but `dependency-boundaries` 371/4; one of the four needs a database and passes with the sandbox one, the other three (`matrix lock and legacy-process waits`, the two `cannot record its lease`) fail the same way at `7f46a2f2a`, before this round. `dependency-boundaries` 17/0 without its container-removal and matrix tests, which need real Docker.

## Not verified
- Full CI; the architecture tests that need real Docker. RENTAL-FORMS-1's charge preview showing the new refusal (that packet is not on this branch). The three hand-over and meter sentences on PostgreSQL: unit or existing integration cases only. A signed-in browser press: the sentences reach the screen by the path existing billing refusals use, not re-driven here.

## Listed, not done
- Review note 1: a BLANK quantity (or end) with one binding is still a raw system error. Note 2: a one-off fee retyped under another component ID is charged again (ADR-0083's component rule); the go-live preview does not say so. Note 3: a re-used plan ID whose meter component reads another stream; Customize cannot bind meters today. Note 4: Generate says "succeeded" while an old fee sits on a draft that cannot be issued.
- A weekly fee billed in ADVANCE, rolled back before the time beside it was first billed: that time is refused for the shared days, in words, though both may be owed. Void the fee or put its rule back.
- A meter charge of a plan that is gone is compared with meters only, as before; the ruling covers time and recurring fees.
- A plan bound again under the same ID with CHANGED terms or bindings gets a new price digest, so a record billed before is refused, now in words (`billing.pricesReplaced`), and voiding does not help. Which price such a record should then use is a pricing ruling: the owner's.
- A plan version that keeps a meter component's ID but reads another stream continues the old coverage. The stored charge has no stream; needs a stored key (migration).
- With ONE binding, "no price is published" and "no hand-over recorded" are still raw errors, as on main (with several they are worded).
- After a rollback the stale fee's own draft must be sorted out by hand or by binding the fee again; no screen lists such drafts.

## Decisions
- Beyond days billed twice (B1), the rule at Generate is the rule at binding, so a different fee (its own component ID) is a different fee.
- A new draft rather than a refusal for time beside a held-back fee: refusing is the fault being fixed.
- `unknownCoveragePlans` stays: controls `bm1-rolled-back-plan-known` and `bm1-quote-only-plan-known` keep their text and kills. `bm1-coverage-read-before-lock` is re-pointed (one line between its two moved).
- Domain error texts are unchanged except one new one (a price pin whose table is gone); existing tests match them.
- Shared files touched: only what `regen-shared` and the shard packer wrote (`ci.yml`, `package.json`, `run-matrix.sh`, producers, hygiene, one shard tag of `owner-clicks-second-approver`).

## Test it yourself
1. `node --import tsx --test test/unit/billing-followups.test.ts` (one second).
2. With PostgreSQL: `node --import tsx --test test/postgres/billing-fee-rolled-back.test.ts` and `test/postgres/billing-plan-id-reused.test.ts`, `test/postgres/billing-price-kind-replaced.test.ts` (four to five minutes each).
3. In Customize: bind a daily plan and a fee named "cleaning" to a record type; publish both prices; Generate; issue the invoice. Press "Roll back the latest change". Move the record's end two days on and press Generate: one new draft with the two days only. Bind the fee again and press Generate: nothing new. Set the quantity to 0 on a new record: a sentence tells you so. Issue a finished week at a daily price, roll back, bind a flat weekly price, Generate: refused, naming the 210.00 and its days.
