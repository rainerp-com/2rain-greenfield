# RETURN-CREDIT-1 — Billed goods that came back offer a credit note, already filled in

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/RETURN-CREDIT-1` from `packet/BATCH-257` e6a60db35 (RETURN-PART-2 joined), 287962af9 merged at the end. Critical: money. **No migration, permission kind, role, change kind or AI exception.** Reader rung 157 is provisional: that branch still moves. The six PostgreSQL files stand in shards 214, 216, 221, 230, 250 and 251 (256 is the most a GitHub matrix holds).

## Start
- **Exists:** "Put back" names the billed lines and says that nothing was credited (`line-position.ts`); a credit note takes back chosen invoice lines, never more than was billed (0241); a button of a record that makes another through that type's own create (`docgen-capability-executor.ts`); "Add to <type>".
- **Missing:** nobody joined them: a person typed the credit from memory, and nothing counted goods.
- **Slice:** one more target of the existing button block (`documentGenerations[].target.kind: credit`), and one box in "Add to". Any record type whose lines take stock with part returns and are billed by lines.
- **Left:** see Follow-ups.

## Claims
1. After a return is confirmed, "Draft a credit for what came back" stands on the order and on the return. It makes one DRAFT credit note per invoice, one line per billed line: what came back and is not credited yet, at the price it was billed at. The review shows every line first. Nothing is issued, refunded or used; the draft is dated today (never before its invoice) and a person may lower or remove lines.
2. **Cents.** The part due for all that is credited so far (half up), less the part before, as `stock_part_minor` counts. The last part takes exactly the rest.
3. **Never a second credit for the same goods.** Everything is worked out again under the locks of the order and its invoices; if it differs, nothing is made. An open draft of the invoice is named, not doubled. A credit that states a quantity is refused at its review and at Issue when more would be credited than came back, whoever made it, such as a removed draft put back. A credit issued meanwhile makes a review stale. A voided credit frees its goods.
4. **Never more than was billed** less what is credited, typed credits used on the invoice included; the page says when that lowers the draft. **A credit without a quantity is money whose goods nobody stated** (ruling in ROUND-254): it is taken off the draft once and settles no goods, and the page says the way out: "CN-1 took back 36.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity." While goods stand open like that, nothing says "nothing left to credit".
5. **Which bill:** the newest invoice of the line first, each up to what it billed; the page says so. A line changed after it was billed is left to a person: no price is guessed. Goods not billed, or on a draft invoice: no credit, and the page says so. Hours, rate cards and fees are not touched.
6. **CREDIT-USED-ELSEWHERE-1:** typed credits of the customer, used on any invoice, held, paid back or unused, are named before the draft (number, amount, day, where). It warns only. The newest five are named, the rest counted; a used-up one dated before the invoices is left out.
7. **"Send them again: Yes"** does not stop a credit. The page says that sending them again bills nothing by itself; tested: "Bill lines" then finds nothing new. A credited line stays billed; no text promises otherwise.
8. A person who may not read the invoice, its lines or their amounts gets no button, no sentence and no figure; a press is refused without one.

| 7 billed at 40.00 less 10% (36.00 each, 252.00) | back | credited before | draft |
|---|---|---|---|
| 36.00 credited by hand without a quantity, 2 back | 2 | 36.00 | 2 for 36.00 |
| 1 more back | 3 | 36.00, and 2 for 36.00 | 1 for 36.00 |
| asked again | 3 | 108.00, 3 by quantity | nothing; the customer owes 144.00 |

Others: 0.10 for 3, one at a time: 0.03, 0.04, 0.03. 2 cases of 12 at 100.00: 3 back 12.50, 1 more 4.17. 5 serials at 100.00: S-2 back, 20.00, named. Two invoices of 5 at 100.00, 7 back, 3 out: 5 for 100.00 on the newest, 2 for 40.00 on the older.

## What a credit stores (for BILL-TAKEN-1)
Each line links the INVOICE LINE, holds the amount, and "Quantity back" (`target.quantityFieldId`): how many came back, in the item's stock unit; empty means money, not goods. It writes no claim row. BILL-TAKEN-1's round 3 gives the credit type its own Quantity (`credits.quantityFieldId`): at the join `returnCreditMembers` names that field instead of adding one, and `returnCreditTerms` must also admit its `taken` lines; a claim's own quantity is read already. The sentence of claim 4 is one function, `creditWithoutQuantityWords` (`return-credit.ts`), marked JOIN: BILL-TAKEN-1's round 4 replaces it. Its question on the credit's review ("How many came back? Leave it empty only for a price reduction.") is built there, not here.

## Decisions
- Goods that came back and were ALREADY sent out again are not credited: the customer has them, on the same bill. Before they leave again they are. Crediting them would give goods away; the page names them, and a person can still type a credit.
- An open draft credit blocks its whole invoice, also for another line or order of it.
- Sales tax: nothing decided. An invoice type with tax cannot have a line credit today (CREDIT-PART-1), so no box appears for it. Owner's list, unchanged.
- The box stands in the signed-in "Add to" form and the assistant's same choice; the installer-side Customize screen has no form for it.

## Controls (`test/evidence/RETURN-CREDIT-1.expected-red.json`, 14)
Each one run in the sandbox: red for its own reason, green again after restoring (run after the ruling; only one drafting sentence, shard tags and merged test files changed since).
`return-credit-goods-twice`, `-money-twice`, `-goods-with-the-customer`, `-older-runtime`, `-two-presses`, `-open-draft-not-named`, `-issued-beyond-the-return`, `-over-the-invoice`, `-elsewhere-not-named`, `-older-invoice-first`, `-of-a-draft-invoice`, `-price-guessed`, `-of-another-company`, `-without-the-right`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- **PostgreSQL: 29 files, 169 tests, 0 failed.** The six new files (20 tests: `return-credit`, `-edges`, `-left-out`, `-numbers`, `staff-return-credit`, and the clicked `owner-clicks-return-credit`) ran on the final merged code. `credit-invoice-lines`, `-typed`, `-after` and `owner-clicks-put-back` ran after the ruling on credits without a quantity. The other 19 neighbours (billing, stock returns, open items, held money, document buttons) ran before that change and were not run again.
- **Unit:** 3,834 tests. One real red was this packet's own (a shared drafting rule named a selection that was not offered): fixed, and the drafting files run again green. Three needed the pinned Node: green with it.
- **Compiler, integration, agent, web:** 923 tests, 3 skipped. Four reds (Node version, docker, busy machine) are green when run with the right setup, the compile budgets alone.
- **Architecture:** 409 tests, 403 passed. Six need a real docker or a non-root user and stay red here: `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 8 and 20.
- `tsc` 0 errors, production build, boundaries and app release clean; eslint and prettier clean on every changed file; `regen-shared --check` current; expected-red OK (5,487).

## Not verified
Hosted CI and the full matrix; a real model drafting the box or proposing the press. Two invoices of one line, a changed line and another company's invoice are fixture states: no released step of this base makes them.

## Test it yourself
1. Builder: have a credit note "line by line" for your invoice type. Open "Add to Sales orders", tick "Offer a filled-in credit draft when billed goods came back", preview, save, send, approve.
2. Sell 7, take them, press Bill lines, issue the invoice. On the slip press Put back, type 2, confirm the return.
3. The return's page and the order show "Draft a credit for what came back". Press it: the review shows 2 and their price. Confirm, open the draft credit, read it, issue it. The invoice owes that much less.
4. Press it on the order again: the button is gone and the page says that 2 of 2 are on a credit note.
5. Automated: `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/owner-clicks-return-credit.test.ts` (2 minutes).

## Follow-ups
- A second record type billed onto the same invoice type gets the button only together with another box: a change without new storage cannot be sent for review alone yet.
- What was billed is read from the claim, from a copy on the invoice line, or from the unchanged order line; storing it on every bill would also cover a changed line.
- Two or more returns of one line are described together; the credit does not link the return itself.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RETURN-CREDIT-1", "base": "287962af9fa556bcaec1d07b8437582ba2bd9755", "head": "160e8e6caeb63b2ba0d08edc67f3a7ebc4b05d55", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/line-position.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "docs/execution/packets/RETURN-CREDIT-1.md", "package.json", "packages/canonical-model/src/capability-inserts.ts", "packages/canonical-model/src/document-generation-schema.ts", "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/line-totals.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/return-credit.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/document-generation.ts", "packages/customization/src/index.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/customization/src/return-credit-draft.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/docgen-capability-executor.ts", "packages/postgres-provider/src/docgen-credit.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/return-credit-plan.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/RETURN-CREDIT-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/RETURN-CREDIT-1.json", "test/helpers/put-back-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/return-credit-world.ts", "test/helpers/staff-credit-lines.ts", "test/postgres/owner-clicks-return-credit.test.ts", "test/postgres/return-credit-edges.test.ts", "test/postgres/return-credit-left-out.test.ts", "test/postgres/return-credit-numbers.test.ts", "test/postgres/return-credit.test.ts", "test/postgres/staff-return-credit.test.ts", "test/unit/learn-tour.test.ts", "test/unit/return-credit.test.ts"], "symbols": [{"path": "packages/canonical-model/src/return-credit.ts", "name": "returnedCredits"}, {"path": "packages/canonical-model/src/return-credit.ts", "name": "creditWithoutQuantityWords"}, {"path": "packages/postgres-provider/src/return-credit-plan.ts", "name": "planReturnCredit"}, {"path": "packages/postgres-provider/src/return-credit-plan.ts", "name": "returnedQuantityProblem"}, {"path": "packages/postgres-provider/src/docgen-credit.ts", "name": "executeCredit"}, {"path": "packages/customization/src/return-credit-draft.ts", "name": "returnCreditMembers"}]}
```
