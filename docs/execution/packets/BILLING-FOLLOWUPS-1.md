# BILLING-FOLLOWUPS-1 — a rolled-back fee no longer stops time; the same work is never billed under two plans; quantities refused in words

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILLING-FOLLOWUPS-1` from `packet/BATCH-251L` `cacd284d7`. Money: Critical. No migration, no new permission or grant, no reader rung, no new setting. Stops: none.

## What exists, what was missing, what is built
- Exists: one Generate drafts every plan bound to a record type; what was billed ("coverage") is kept per record and plan ID (0082). `chargesBilledAgain` had no predecessor: Generate refused on ANY live charge of a plan it does not draft, and never compared a plan it does draft with its neighbours.
- **N2, real on the base.** Time and a fee billed, the fee rule rolled back, two more days agreed: refused `billing.coverageUnknown`, for time that nobody had billed.
- **N3, real on the base.** Quantity zero: "semantic operation execution failed".
- **N5, found by the search, SILENT on the base.** A weekly time plan bills a week, 210.00, issued. It is rolled back. Its plan ID is used again for a monthly fee, beside another weekly time plan. The ID counts as known and its monthly review is not due, so nothing compared the old week: Generate drafted a second 210.00.
- Built, one rule for both: every live charge of the record, under whatever plan, is compared with every OTHER plan the Generate drafts, by the rule binding already uses (`billedTwiceProblem`): time beside time, the same meter, a fee with the same component ID. Only such a clash refuses.

## How it decides (what a reader should attack)
- What a charge billed is read from its own stored `occurrence` (`["time",..]`, `["fee",..]`, `["serviceStart"]`, `["serviceEnd"]`, `["meter",..]`, `["pct", base]`), written once by the calculation and immutable (0082). Not from the plan, which may be gone or changed. An unknown occurrence counts as a clash.
- The meter stream is not in the occurrence. It is read from the charge's plan while that plan is drafted; if the plan is gone, any meter clashes. So a rolled-back meter rule still stops another METER plan (in words), never time or fees. Likewise a percentage of a fee whose plan is gone clashes with any percentage of a fee.
- Old charges are read with the existing `platform.billing_coverage_state`, inside the same transaction, after the locks. Nobody can add charges under a plan the live release does not draft (the write fence is held).
- **Held-back draft.** A draft that still carries a charge of a plan that is gone takes no new line. Once the record changes, that charge can no longer be issued (`openItem.lineSourceChanged`) and it would hold the whole draft. Stale time on it moves to a new draft.
- **The rolled-back fee itself.** Issued: it stays issued. On an unchanged draft: it can still be issued with that draft. On a draft whose record changed: it stays there, visible, and issuing refuses; binding the fee again re-drafts it once.
- The refusal names the old plan and the plan that would bill again, and both ways out: void that invoice, or put the earlier billing rules back.
- N3: `billingAnswer` words the calculation's own refusals about a person's record, at the one place the quote and Generate share, for one binding or several: zero, negative or over-precise quantity; hand-overs with different quantities or units; meter readings on more than one unit; readings that fall, clash or lie in the future; dates over ten years; prices of earlier plan terms. A coded error or any other failure passes unchanged.

## Controls (`test/evidence/BILLING-FOLLOWUPS-1.expected-red.json`)
@@CONTROLS@@

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16, zone data `zone-data/icu`)
@@GATES@@

## Not verified
- Full CI. The three hand-over and meter sentences on PostgreSQL: unit or existing integration cases only. A signed-in browser press: the sentences reach the screen by the path existing billing refusals use, not re-driven here.

## Listed, not done
- A plan bound again under the same ID with CHANGED terms or bindings gets a new price digest, so a record billed before is refused, now in words (`billing.pricesReplaced`), and voiding does not help. Which price such a record should then use is a pricing ruling: the owner's.
- A plan version that keeps a meter component's ID but reads another stream continues the old coverage. The stored charge has no stream; needs a stored key (migration).
- With ONE binding, "no price is published" and "no hand-over recorded" are still raw errors, as on main (with several they are worded).
- After a rollback the stale fee's own draft must be sorted out by hand or by binding the fee again; no screen lists such drafts.

## Decisions
- The rule at Generate is the rule at binding, so a different fee (its own component ID) is a different fee.
- A new draft rather than a refusal for time beside a held-back fee: refusing is the fault being fixed.
- `unknownCoveragePlans` stays: controls `bm1-rolled-back-plan-known` and `bm1-quote-only-plan-known` keep their text and kills. `bm1-coverage-read-before-lock` is re-pointed (one line between its two moved).
- Domain error texts are unchanged except one new one (a price pin whose table is gone); existing tests match them.
- Shared files touched: only what `regen-shared` and the shard packer wrote (`ci.yml` shard list, `package.json`, producers, hygiene).

## Test it yourself
1. `node --import tsx --test test/unit/billing-followups.test.ts` (one second).
2. With PostgreSQL: `node --import tsx --test test/postgres/billing-fee-rolled-back.test.ts` and `test/postgres/billing-plan-id-reused.test.ts` (about four minutes each).
3. In Customize: bind a daily plan and a fee named "cleaning" to a record type; publish both prices; Generate; issue the invoice. Press "Roll back the latest change". Move the record's end two days on and press Generate: one new draft with the two days only. Bind the fee again and press Generate: nothing new. Set the quantity to 0 on a new record: a sentence tells you so.
