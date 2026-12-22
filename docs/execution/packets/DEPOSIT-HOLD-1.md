# DEPOSIT-HOLD-1 — Hold a customer's money against a record

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51031091816

## What exists, what is missing, the slice

- A customer receipt is a receivable credit: Dr undeposited funds / Cr receivable (`linked-document-draft.ts`, `draftCustomerReceipt`). Its unapplied balance is the customer's credit.
- The core caps every application at the smaller balance, for one company, customer and currency (`open-item-capability-executor.ts`, `#apply`). Apply and unapply write **no journal**.
- A refund is a receivable debit crediting cash. Its own issue takes its whole amount from one posted credit in one step (`openItem.issueApply/v2`, `customer-credit-refund.ts`).
- The journal writer admits only `receivable` and `payable` control legs from open items (`0210_posting_rule_step.sql`), so no existing path can post the control role `customer_deposits`. `other_current_liability` is ratified (ADR-0093), is not a control role, was already an admitted counter and is in the starter chart (2500).
- Missing: a way to move received money to a liability for a named record, and back.
- **Built:** the refund block takes one more choice, "Hold it for a <record type>". A hold is the refund's document with a required "Held for" link, crediting `other_current_liability` instead of cash. No new posting path, reader rung, permission or grant.
- **Not built, the alternative:** the receipt itself posts Dr funds / Cr `customer_deposits`, and applying it to an invoice posts Dr deposits / Cr receivable. That is one step for staff on a protected account. But applications would write journals, the writer would admit another control role, and statements and ageing would have to leave deposits out: a migration and an ADR-0093 ruling.

## Claims

1. **Set up:** in Customize the owner picks a posted customer credit, the record type it is held for, names and a number prefix. The AI drafter drafts the same change (`customerCreditHold`) through the same builder, preview and review. No new AI exception.
2. **Take:** issue a receipt, then issue a hold from it. The books show Dr receivable / Cr the liability. A hold cannot exceed what the receipt has left.
3. **Give back or use:** on the receipt open "Show held amounts" and release, then void the hold. Until the void, the receipt cannot be held again, refunded or applied: the page says to void the hold first. After it the credit can be refunded or applied to an invoice, in parts, and any rest held again.
4. **The record page** shows each hold and the sum still held, and says to release it before closing or cancelling. A released hold that is not voided is its own line ("was released but is still booked as held"), never in that sum. The two together equal the liability account.
5. A receipt used in several ways (held, invoiced, refunded) now shows its applied amounts. Before, the page refused to list them once two application types were used.

## Review round 1 (REVISE at 6de53f897) and what changed

- **B1, right.** The new test failed first with "the same money was held twice". One combined release-and-void needs a new binding (each writes under its own confirmed grant), so the ruling's second way is built: `#refuseUnvoidedHold` refuses every use of a receipt while a hold it funded is released but not voided, in the review step and again under the receipt's lock. The page shows the released hold on its own line.
- **B2, right.** Only the hold type's own "Held for" link counts, once per type (`heldForRelationId`, shared with the checker).
- **N3, by ruling.** Migration `0226_open_item_plan_intercompany.sql` (number provisional): a posting never picks an account set aside for another company by itself; chosen in the account map, it is used. Unavoidable: the account is picked in SQL and the runtime cannot read the designations. It covers every open-item posting. No table or grant.
- **N6** done, with the account rule in the setup text. Two control claims that promised too much now claim only the review step.

## Controls (`test/evidence/DEPOSIT-HOLD-1.expected-red.json`)

New: `released-hold-not-held-twice`, `released-hold-not-applied`, `intercompany-account-not-picked` (PostgreSQL), `one-hold-counted-once` (unit). Changed: `record-counts-live-holds-only` (unit). Unchanged: `held-money-is-not-income`, `hold-needs-received-money`, `hold-draws-on-posted-credit`, `held-more-than-received`, `held-from-another-customer`, `funded-hold-not-voided`.

## Gates

Round 1, Node 22.22.2: typecheck, eslint and prettier on touched files, `regen-shared --check` and expected-red `validate` (4806) pass. Unit, architecture and binding tests: 240 of 241 in eight files; the one failure (`repository-hygiene`, "matrix lock and legacy-process waits") was also red before this round, where it was put down to the missing Docker.
PostgreSQL, sandbox, all 16 files pass: `staff-held-money`, `staff-refund-draft`, `-settlement`, `-credit`, `-publication`, `staff-guided-refund-review`, `staff-return-refund`, `staff-deposit-settlement`, `staff-receipt-payable`, `staff-supplier-settlement`, `open-item-issue-apply`, `open-items`, `builder-payable`, `ledger-intercompany`, `ledger-intercompany-gateway`, `owner-clicks-sale`.
The four new controls and the changed one ran red and restored; the six unchanged ones ran red before this round, not again.
`check:schema` fails here, before this round too: this sandbox sorts the two `attest_booking_approval` overloads the other way. The snapshot keeps the committed order and adds only 0219's two functions. CI must confirm it.
Not verified: the sentence on the signed-in issue and payment pages (the test reads it from the engine), the page text for part-released money in a browser, a release racing a use, hosted CI.

## Test it yourself

1. Customize, on a record page: "New customer refund". Under "What to do with the credit" choose "Hold it for a ...". Preview, save, send for review, approve.
2. Books: have one active account of kind Other current liability. With two, choose one in the account map; until then a hold is refused by name.
3. Issue a CAD 300 customer receipt. Create a hold for CAD 300, choose the customer and the record, issue it and pick the receipt. The record page says CAD 300.00 is still held.
4. On the receipt: "Show held amounts", Release, confirm. Try to hold or refund it now: it is refused and says to void the hold. On the hold: Void. The record says nothing is held. Apply CAD 80.05 to an invoice and refund or hold the rest.

Or run `node --import tsx --test test/postgres/staff-held-money.test.ts` (sandbox recipe in the brief).

## Decisions

- Account (N2, owner's ruling): `other_current_liability` stays; no switch to `customer_deposits`. A person can still post to it by manual journal.
- No tax or income choice was made: a hold is untaxed like the receipt, and income arises only from the invoice.
- `staff-refund-draft.test.ts`: the "exposed the change" pattern bans "patch" and so matched the newly listed label "Dispatch orders". It now excludes only "dispatch", and ignores case. One expected answer there also lists the hold targets.
- Edits near other topics: the receipt's payment form (`surface-runtime.ts`, `surface-contract.ts`) and `open-item-role.ts` (the posted-credit rule now covers holds).

## Follow-ups

- Release and void stay two confirmations; one combined step needs a new binding. A receipt can itself be voided between them; the hold's line still says to void it.
- The record shows held and given back. What was later applied or returned is shown on the receipt, not split per record: Customize refuses totals over posted money documents.
- Closing or cancelling a record with held money warns on its page; it is not refused.
- N1: a hold may name a record of a different customer; the money stays its own customer's. The row does not name the customer yet.
- N4: a person who may not read the holds sees "could not be shown" on each such record page.
- An owner-by-clicking journey, and a supplier-side mirror (money we leave with others).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DEPOSIT-HOLD-1","base":"817c849c77ad828ca59a619a2592d0365a972546","head":"49da8fa68358648c0075261a2677827dcaf952cc","changedPaths":[".github/workflows/ci.yml","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","db/migrations/0219_open_item_plan_intercompany.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/open-item.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/open-item-posting.ts","packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/customization/src/open-item-posting.ts","packages/customization/src/open-item-role.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/DEPOSIT-HOLD-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-held-money.ts","test/helpers/staff-payment-form.ts","test/postgres/staff-held-money.test.ts","test/postgres/staff-refund-draft.test.ts","test/unit/customer-credit-hold.test.ts"],"symbols":[{"path":"packages/customization/src/customer-credit-refund.ts","name":"heldRecordTargets"},{"path":"apps/web/src/surface-runtime.ts","name":"heldMoneyRows"},{"path":"packages/canonical-model/src/open-item.ts","name":"heldForRelationId"}]}
```
