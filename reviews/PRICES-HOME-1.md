Verdict: ACCEPT
2f4465d0dfb9f05eb7e2bfdcaaf8db79bb7faab6
# PRICES-HOME-1: third code review (`git diff 8f5327edc 2f4465d0d`; read only, nothing was run)
The false 0.00 is gone. Without a "Credit limit" rule, a company that has invoices of its own reads its limit, three blanks and "Not worked out: your own invoices are not counted here". No blocking point. The changed test still has to be seen green.

## What was asked
- **The old guard on `queries.companies` is gone: safe.** The new one asks whether the page states a credit status. Two reads do: the customer's page and the built-in order's page, and both declare the list of companies whenever they declare the status. A purchase order, a line and every other read state none and leave at once. The order's page is now cured too: it told the same untrue 0.00. The path that adds up the rule's figures still starts only on the type the rule is about.
- **Limit and hold.** The limit is not touched. "On hold" stays, on both pages; only the other words are replaced.
- **Who may not read the figures learns nothing new.** The sentence depends on the design alone, never on a record or an amount: it is the same for every customer and every reader. It tells that the company has invoices of its own, nothing else.
- **Built-in orders only:** no type with an open amount that a customer owes, so nothing changes; the shipped application has none. **With the rule:** this branch is passed over and the figures and rights are those of the second read.
- **Suppliers and others.** A supplier's own bill is `payable` and does not count, nor does an open amount that names another type. The unit test holds both. (The page of a supplier, see Filed 2.)
- **The definition is parsed once** for each release a process serves, at the first need, and kept: it is the same object the open accounts already used. For each request there is only a short look through its lists.
- **Who else uses the status?** No product code decides by it. It is a text on those two pages; no rule, list column, export or total names it. The assistant reads the same text, and the sentence tells it the truth. What decides about a hold or a limit (the built-in Confirm, the rule) reads the stored fields.
- **Red without the code:** 90.00 is owed on an own invoice and the limit is 100.00; before, the page said 0.00 open and 100.00 available.
- **Bytes and the rest:** no definition is touched; no other product file changed.

## Filed (no round)
1. A customer without a limit read "No limit", which is still true; it now reads "Not worked out". Keeping "No limit", as "On hold" is kept, would be better.
2. The same page serves a party that is only a supplier: it reads the sentence there where it read "No limit" and 0.00. Harmless; the cure of 1 mends it for most.
3. In a company with the rule, `release().storage` parses the definition as well, although only the storage is wanted. Once for each release; two getters would spare it.
4. The order's page has no test of its own for the sentence.
5. The record still says nothing of B1, the older gap, the two controls, this change or the verdicts, and "Filed" says "Nothing". The first line under Limits needs the sentence too. To do before Status BUILT.

## At the join, beside what stands below
- `serving-gateways.ts`: keep `openAccounts` above the query gateway, used by both `withOwnCredit` and `openItems`. COST-HOME-1 changes only the import and the inner reader; BATCH-275 adds a gateway elsewhere in the file.
- Any test of BATCH-275 that reads built-in credit figures in a company with its own invoices and no rule now reads blanks: right, not a fault. Run `bill-taken-credits` and `customer-credit` there.

---
# Below: the second code review, as it stood
Code verdict then: ACCEPT
8f5327edcce1818da57d007aa479d18036106f1d
# PRICES-HOME-1: second code review (`git diff ebc7c0faa 8f5327edc`; read only, nothing was run)
B1 is cured, on the customer's page and in the rule's sentence. No blocking point is left. One request of the lane's note is neither built nor answered in the record (the false 0.00, below); it is older than this packet and not in this diff. The new test and the two new controls still have to be seen green, and red.

## B1: cured
- **The page** (`own-credit-read.ts` `readsAllThatCounts`, `credit-limit.ts` `builtInCreditReads`). To the invoice and the order it adds every read that the customer's page itself declares, so `commercial_lines`, whose right is `sales_order_line_read`. One "no" gives the limit and four blanks: no sum, no count, no order, no status. The built-in part is not left out of a sum, so no figure looks complete and is not.
- **It does not say in words** that something is left out. It is blank, as it always was for who may not read a part; a sentence there would be other bytes. No wrong total, so no finding.
- **The rule's sentence** (`credit-limit-fact.ts`, and the reads that are granted for it in `record-fact.ts`). Both take the same function, so the right is fetched and asked, and nobody who holds it loses the figures. Who lacks it reads "goes over the credit limit of its customer. You cannot see the figures. Ask somebody who may." The action is still stopped, and such a person still cannot let one through.
- **The right company.** The page asks in every company on the list, each by name. The rule asks in the company of the record, and tells figures only when all that counts is of that company.
- **Bytes.** `compileCreditLimit` and every definition are untouched. The added function reads the published catalog at run time only, so a rule that is live already is cured too, with its bytes unchanged.
- **Red without the cure.** The test takes the line right away with an own 90.00 and a built-in 5.00. At c4f17befb the page has to say 95.00 where blanks are asked. Each control takes the lines out of one of the two places, and the text it expects is what that place would then say. The older test of the sentence now also refuses `commercial_lines` by name.
- **Anything else changed?** Only the coverage decision for `catalogPricing` (a test file). No other product file.

## The other requests
- **The same gap in the rule's sentence (my Filed 2): stands**, in a commit of its own, with a control.
- **The false 0.00 (my Filed 1, third in the note): does not stand.** A company with the sales module that bills with its own invoices and has no rule still reads open 0.00 and the whole limit as available. The note allowed leaving it only if the record says so; the record says nothing and "Filed" says "Nothing". Blanks need no other bytes: the release already says at run time which types are open amounts and whom they name, and `readCreditPosition` can answer `position(null, null)` there. Only words such as "not counted" would change the shipped page. **To do before CODE FINAL: build the blanks with one test, or write it under Limits and Filed as a packet of its own.** If it is built, that commit wants a short read.
- **Speed (my Filed 3): not done**, and it was not asked.

## Filed (no round)
- The record does not yet tell of B1, the older gap, the two controls or this verdict.

## At the join, beside what stands below
- `record-fact.ts` and `record-facts.ts` are changed in BATCH-275 and in SELL-HOME-1 as well. Keep `builtInCreditReads(c, queries)` in the `creditLimit` entry, and the export `factCatalogs`.
- Keep the two uses of `builtInCreditReads` in `own-credit-read.ts` and `credit-limit-fact.ts` together with that entry: with the entry alone lost, everybody would read "You cannot see the figures".
- Controls: eight in PRICES-HOME-1 now.

---
# Below: the first code review, as it stood
Code verdict then: REVISE
ebc7c0faa86144ff7c3f6f772ffa5715e497f369
# PRICES-HOME-1: code review (`git diff 610cd3762 ebc7c0faa8`; read only, nothing was run)
FOR THE LANE. The prices are sound and the figures on the page are the rule's. One point blocks: a right that the page kept until now is no longer asked. The cure is one line, one test and one control. The next read is of that alone.

## Blocking
**B1. The customer's page tells the value of built-in orders to a person who may not read their lines.** `packages/postgres-provider/src/own-credit-read.ts:68-72` (`readsAllThatCounts`).
- The list of reads that are asked takes the built-in part from `rule.builtIn.readQueryIds`: the invoice and the order (`canonical-model/src/credit-limit.ts:419`). What an order is worth is worked out from its LINES, and these have a right of their own, `sales_order_line_read`. The page itself declares that read (`lines: commercial_lines`). For the company's own types the line's read IS in the list (`readQueryIds` of a work); only the built-in lines are missing.
- **Until now it was kept.** Without the rule the page reads through `commercial_lines` and shows blanks when it is denied; with the rule it showed blanks to everybody. An order's own totals are refused without that right (`test/postgres/commercial-totals.test.ts`, "without line read they are not computed from lines the caller may no longer see"). Role rights are ticked one by one, so such a role can be made.
- **Scenario.** Limit 5,000.00, rule "Credit limit" on the company's own order type. One own order agreed at 90.00, one built-in order confirmed, 10 at 100.00. A role reads customers, companies, invoices, orders and the own type with its lines, but not `sales_order_line`. The order's page refuses the total. The customer's page now says agreed 1,090.00, available 3,910.00; less the 90.00 this person sees, the order is worth 1,000.00. Expected: the limit and blanks.
- **Cure.** Ask the page's own declared reads as well: hand `model.queries` to `readsAllThatCounts` and add `...Object.values(model.queries).map((one) => one.targetId)` to `queries`. Without the sales module that is only the list of companies. Do it here, not in `compileCreditLimit`: the compiled rule, and so designs that are approved already, keep their bytes.
- **Test** in `credit-limit-together.test.ts`, at "the page of a customer states what the rule adds up" (limit 100.00, own 90.00, built-in 5.00): take `sales_order_line_read` away; the page must say 100.00 and four blanks. Without the cure it says 95.00 and 5.00. One control (permissions).

## Read and found right
1. **Price.** The catalog's declaration is made out of the one binding the sales order uses; every field of the document is put in by the priced record in both ways (currency, customer, day, frozen day, quantity, evidence, override right). The unit test compares the whole added definition with and without the module, field types included, so the server's finder gets the same rule: dates, breaks, lists, groups, currency, refusals, frozen price. A catalog that lacks a part prices nothing and does not compile.
2. **Figures.** `ownCredit` and `settlementExposure` are the functions the rule and the built-in Confirm decide by, read in one repeatable-read snapshot, or until two answers agree. Own and built-in papers are different tables, so nothing counts twice. Drafts and voids are out, credits and unused payments come off, the sum is rounded up once. An amount that is not filled in, more than 5,000 lines, or a company that is not on the person's list gives blanks. A joined customer: the page and the rule ask by the same link.
3. **Rights, all but B1.** Every company, every own type with its lines, every kind of charge, own-records-only and agreed rates are asked. A field that an open amount uses, or a built-in one, cannot be hidden from a role, so no hidden field leaks through the sum. An AI employee is held to one company and gets blanks. Refusals become blanks, no error text. Figures where blanks stood are inside the existing rights once B1 is cured.
4. **Bytes.** With the sales line present `linePricing` writes the same key in the same place and the page's query is built from the same parts; no shipped release file is in the diff. `check:app-release` has to say it. An older runtime refuses a release with `catalogPricing` in its strict reader; an older release in this runtime reads as before.
5. **No false 0.00 from this packet.** No rule and no module: the limit and blanks. No rule, with the module: as before, see Filed 1.
6. **No trade word**, and no list named in generic code.
8. **Tests** fail without the code; the six controls each break one claim.

## Filed (no round)
1. **Older than this packet, for the orchestrator:** a company with the module (every shipped application has it) that bills with its OWN invoices and has no "Credit limit" rule reads open 0.00 and the whole limit as available, for only built-in papers are read. Byte for byte today's page. Blanks wherever an own type of open amount names the customer would be right; a small packet of its own.
2. **Older than this packet:** the rule's sentence on an action has B1's gap too (`credit-limit-fact.ts:151-154`): it tells "agreed and not billed" with built-in orders in it to who may not read their lines. Same cure, at run time.
3. **Speed.** The rights are asked one after the other: companies × (1 + 2 × reads), so 10 companies and 8 reads are 170 decisions. On a page they are answered from the grants read once. Read outside a page snapshot each is a transaction of its own. Putting the companies and the rights inside the same `joinOrOpenReadSnapshot` as the figures cures it, and makes rights and figures one moment. Worth doing with B1, not asked. The figures cost one question for each kind of charge and about seven for each own type.
4. A dollar invoice beside a limit in CAD is left out and not named on the page. It is in the record's Limits; the rule decides the same.
5. `customerCreditQueries` is still called from the sales workspace, and only the test helper builds an application without it. The packet that takes the module out must call it from the builder.
6. A query policy narrowing, where a deployment sets one, is not asked by the new read. The staff server states "none".

## At the join
**Keep**
- `serving-gateways.ts`: `withOwnCredit` stays outermost around `readModels[COMMERCIAL_CAPABILITY_ID]`. COST-HOME-1 changes what is inside (`commercialReadModelWithStoredCost(runtimePool)`); keep both.
- `test/helpers/without-built-in-orders.ts` (conflict with COST-HOME-1): both blocks, the customer's page with `linePricing` and the item costs, all before `dropDanglingReadModels`.
- `built-in-orders-exit.test.ts` (conflict with COST-HOME-1): `GOES_WITH_THEM` becomes empty, `STEPS_THAT_FAIL` goes as there, `CHANGES_THAT_WORK` stays as here, and the loop over both modules stays.
- `compiler.ts`: the check of `catalogPricing` beside COST-HOME-1's `costQueryReads`. `schemas.ts`, `role-reads.ts`, `link-set-dependents.ts` and `merge-points-at.test.ts`: the rows of BATCH-275 and these.
- `CREDIT-LIMIT-2.expected-red.json`: `credit-limit-page-too-much-room` from here. `credit-limit-open-for-staff` is changed in both BATCH-275 and SELL-HOME-1: its text must be the joined line of `STAFF_PARTS_CLOSED.guardMove`.
- Suites postgres-594 and 595 are taken in BATCH-275: new numbers in `ci.yml`, `package.json`, `run-matrix.sh` and the producers list, then `regen-shared`. These four files conflict with all three branches. SELL-HOME-1 touches no product file of this packet.

**Run**
- PostgreSQL: `prices-home`, `prices-home-own-records`, all `credit-limit*`, `customer-credit`, `commercial-totals`, the price source and priced line files; with BATCH-275 also its void and part-billing files, for "agreed" reads what issued invoices took; with COST-HOME-1 its cost files, for the order's page goes through the same door.
- Without a database: `prices-home`, `customization`, `merge-points-at`, `built-in-orders-exit`, `repository-hygiene`, `surface-data-binding`, `check:app-release`, `check:demo-release`.
- Controls: PRICES-HOME-1 (with the new one), CREDIT-LIMIT-2, PRICE-SOURCE-2.
