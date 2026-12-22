# BUILDER-CUSTOMER-REFUND-1 — Define a cash refund against a posted customer credit

Status: Merged in [PR #324](https://github.com/rainerp-com/2rain-greenfield/pull/324) at `bf741045a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49701016432).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49691213741

## Claims

The builder can propose a refund linked to a posted receivables credit for the same customer. The definition debits receivables and credits cash.

## Decisions

Keep the credit intact. Link the proposed cash refund to the credit through an application. Recheck the direction, account and customer when the definition changes. Exclude refunds from invoice choices for new receipts.

## Slices

The [eight tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667181301/job/152981429708) cover discovery with read access, the generated posting and application, incompatible credits and attempts to reuse a refund as an invoice.

## Controls

The [thirteen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667188076) independently remove requirements for posted sources, the customer link, cash, posting direction or valid application choices. Each failed for its expected reason and passed after restoration.

## Gates

Astra accepted `7547fbfc5`. All 14 preflight steps passed. The unit suite ran locally and on GitHub. The full branch checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund.test.ts`.

## Filed

This defines the refund. Signed-in submission, approval and cash disbursement against a remaining credit still need proof.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CUSTOMER-REFUND-1","base":"a989542fa5310a708e8bf73eadfd463d4fe16ee3","head":"7547fbfc5f0f25b729984045c5768fd5e35b4bc1","changedPaths":["package.json","packages/customization/src/apply/open-item-posting.ts","packages/customization/src/customer-credit-refund.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/open-item-role.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-CUSTOMER-REFUND-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"packages/customization/src/customer-credit-refund.ts","name":"customerCreditRefundTargets"},{"path":"packages/customization/src/customer-credit-refund.ts","name":"checkCustomerCreditRefund"},{"path":"packages/customization/src/customer-credit-refund.ts","name":"draftCustomerCreditRefund"}]}
```
