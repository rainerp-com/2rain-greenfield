# BUILDER-AI-REVIEW-1: a saved guided AI refund stops at staff review

Proof: `test/postgres/staff-guided-refund-review.test.ts` (passes; control
`ai-review-builder-channel-only` in
`test/evidence/BUILDER-AI-REVIEW-1.expected-red.json`).

## What the test proves

A signed-in staff author drafts a listed customer refund in plain English
through the real `PostgresCustomizationService.draftFromRequest`, with a
scripted model, the author's issued view and the live query gateway.

- **Save:** the patch saves on the `conversationalAi` channel, authored by
  that staff member. It is exactly the refund that
  `matchesCustomerCreditRefund` replays against the active parent.
- **Submit:** the test sends it through `prepareStaffReview`, the service
  call behind the signed-in "Send for review". The generation comes from the
  author's own view and read snapshot: pointer, release, fence and policy
  epoch.
- **Refusal:** the call fails with `CUSTOMIZE_CHANGE_NOT_FOUND`. No review is
  prepared, no approval is recorded, and the active release stays the
  published credit release.

So review by a different approver, activation, and reading the released
definition and binding are **not reached** for an AI-saved refund. They are
proven only for Builder-saved refunds
(`test/postgres/staff-refund-publication.test.ts`).

## Where it stops

`prepareStaffReview` admits a patch only when it was saved with
`channel='visualBuilder'` (the `authorize` query in
`packages/postgres-provider/src/customization-service.ts`).

The control widens only that predicate to include `conversationalAi`. With
that change the same call **prepares** the AI refund (the test then fails
with "Missing expected rejection"). The parent replay, storage preparation
and generation checks all pass. At the service layer, the channel predicate
is the only gate.

## Smallest missing links

1. **Service admission.** In `prepareStaffReview`, admit `conversationalAi`
   only for a `changeSet` that `matchesCustomerCreditRefund` replays against
   the active parent. The function already runs that replay for every change
   set. A raw AI change set, or any other AI kind, stays refused. The saved
   channel stays `conversationalAi`, so attribution is kept.
2. **A signed-in submit decision for the AI draft.**
   - The AI draft result today carries no review token. The staff route that
     returns a guided AI draft must mint one, as `staffRefundDraft` does:
     an HMAC over the saved patch ID and the generation the choices were
     offered from, under a label that only AI refunds use.
   - "Send for review" must then stay a separate, explicit staff decision.
   - This belongs to the assistant or Customize staff surface, not the
     drafter.
3. **Nothing new for approval or activation.** The existing staff decision
   approval (a principal other than the author) and `activate` already
   handle a prepared refund review.

After 1 and 2, a follow-up test can extend this one:
- submit through the route's token;
- approve with the existing decision fixture and activate;
- read the active release with `bindOpenItems`: a line-less receivable debit
  posted against cash alone, applied from `custom_customer_receipt`.
