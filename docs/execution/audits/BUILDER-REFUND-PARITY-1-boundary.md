# BUILDER-REFUND-PARITY-1: boundary between the AI drafter and the refund choice

Regression: `test/unit/customer-credit-refund-parity.test.ts`
(controls: `test/evidence/BUILDER-REFUND-PARITY-1.expected-red.json`).

## What holds today

The same cash-refund intent was driven through the Customize staff preview
(`customerCreditRefundPreview`) and the AI drafter's real entry point
(`draftPatchFromRequest`, scripted model), against one release. It was tried
with two credit sources, a customer receipt and a customer deposit, each built
from the existing receipt blocks. For each source:

- the AI entry point returns a parsed change that, once recorded, equals the
  staff preview's change;
- both pin to the same reviewed change, and `matchesCustomerCreditRefund`
  accepts it against the parent;
- the two refunds differ only in the credit their application draws on.

## The gap

The AI drafter has no refund choice. It drafts a refund only as a raw
`changeSet` of `addRecordType`, `declareLifecycle`, `addLink`,
`declareOpenItem`, `declareOpenItemApplication` and `declareOpenItemPosting`,
and the model writes every ID in it. So:

1. **Unlisted IDs reach a parsed draft.** A change set that draws on the
   customer bill (debit side), or on a record type that does not exist, comes
   back `parsed`. Customize apply refuses both later
   (`CUSTOMIZE_OPEN_ITEM_CONFLICT`), so neither is saved, but the drafter does
   not catch them.
2. **The author's read grants never reach the drafter.** A posted credit the
   author cannot read is refused by the staff preview, because
   `customerCreditRefundTargets` takes the actor's readable list. The AI path
   drafts that refund, and it passes the replay check, which looks only at the
   definition. Only the caller's live grants would stop it.
3. **The selection is not reused.** The staff path chooses from
   `customerCreditRefundTargets` and builds the change with
   `draftCustomerCreditRefund`. The AI path uses neither.

## Why it was not closed in this packet

- **No key to hang a refund choice on.** `DRAFTER_KINDS` and
  `DRAFTER_SELECTION_SCHEMAS` are keyed by patch kind, and a drafter selection
  expands into one member. A refund is a whole change set and has no patch
  kind of its own. A selection like `{credit, label, applicationLabel,
  prefix}` that expands through `draftCustomerCreditRefund` would need a new
  drafter key outside `CustomizationPatchKind`, or a new patch kind. The packet
  rules out both.
- **The choices aren't actor-scoped.** `CustomizationTargets`
  (`packages/customization/src/targets.ts`) is built from the definition
  alone. Offering only credits the actor can read means passing the actor's
  readable list into the drafter's targets. That is a shared contract change
  in the service that builds them.

## Bridge request (smallest)

1. Add an optional `customerCreditRefunds: CustomerCreditChoice[]` to
   `CustomizationTargets`. The Customize service fills it from
   `customerCreditRefundTargets(definition, readable)`, using the same live
   reads as `staffRefundDraft`.
2. Add one selection-expanding drafter entry. Either:
   - allow `DRAFTER_KINDS` a named composite key whose selection expands
     through `draftCustomerCreditRefund`; or
   - accept a `changeSet` only when it equals that expansion for a listed
     credit.

   Either way the model names only a listed `credit`, plus the two labels and
   the prefix.
3. In the regression, flip the gap assertion: the AI path must then refuse the
   unreadable credit, the bill and the unknown type before parsing, as the
   staff preview does.

No activation, payout or posting change is involved.
