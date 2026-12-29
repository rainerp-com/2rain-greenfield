# BUILT-IN-OUT-1, the join and the end (29 December)

THE BUILT-IN ORDERS, SHIPMENTS, RECEIPTS, INVOICES, BILLS AND PAYMENTS LEAVE THE APPLICATION. You TAKE OVER branch packet/BUILT-IN-OUT-1 at 2092109d0 (draft pull request 382). Its builder has ended; its record docs/execution/packets/BUILT-IN-OUT-1.md is binding and says what went, what stays and why. No new right, grant or migration belongs to this packet. Critical: it takes away what 1,500 files stood on. Nothing merges before a full independent read AND the owner's yes.

STEP 1, JOIN MAIN (5d5a975ddf or later: batches 282 to 285 and the screens). A trial join has 15 conflicts: ci.yml, package.json, scripts/run-matrix.sh, component-registry.ts, ai-draft.ts, customization-service.ts, and nine tests or fixtures.
- An edit of main in a file that this packet deleted (sales/, purchasing/, receiving-section.ts, sales-section.ts, cost-home-shipment.test.ts) is moved to where the thing lives now, or dropped with one line in the record saying why. Read each: a cure must not get lost.
- `applicationExtension` is gone: search apps, packages and test for new uses (281 to 284).
- The release (apps/web/release/) is never merged by hand: compile it again (compile-app-release.ts --pre-tenant-rebaseline, then --check). Then regen-shared, the schema picture of a fresh tenant, golden files, the matrix (each database job at 250 shards or fewer).
- New tests of 282 to 285 that rest on the old orders: run the first script below, read every hit, then --write. First ask of each whether it can stand on a company's own records instead: the count of tests on the frozen design may only shrink against 409 plus what truly cannot move, and the record names each new one with a reason.
- test/architecture/general-blocks.baseline.json: lower its numbers, never raise one.
- What batches 283 to 285 built beside the old orders (search over everything, notices, bills waiting for a yes, bank files, the invoice between companies, reports from the books, cash and credit limits, lists over anything): name in the record, one line each, that it works on a company's own records of the ready-made set, and by which test. One that only worked on a built-in record is a FAULT to cure here, by the block, never by a page.
STEP 2, THE 216 TESTS THAT NEVER RAN on the application as it ships now: the list at the end. Run them in your sandbox in groups that suit its size; a red one is read: a setup (cure the test, never its claim) or a fault (cure the program). Then the tests around what the join touched, workflow-consumer and owner-clicks-distribution again, and one end-to-end test of a workflow that is idle because nothing posts its start any more, and one of a workflow that also READS the old receipt (the rule of batch 284: a company's code never stops an upgrade).
STEP 3, THE RECORD: short; what went, what stays, what a company with old demonstration data does, counts taken anew, each control that went and what lost its evidence, everything NOT verified. Status: BUILT only when all of this is true.
Batch 286 may reach main while you work: join main once more at the end, not before.
Push: "JOINED BUILT-IN-OUT-1" after step 1 (types 0, unit and architecture green), "CODE FINAL BUILT-IN-OUT-1" after step 3. Leave the pull request a draft.

## Script 1, old-design-tests.py (from the repository root; keep it outside the tree)
```python
#!/usr/bin/env python3
"""BUILT-IN-OUT-1: which tests still need the frozen orders design.
Run from the repository root. Prints tests that use a retired record and lack the
first import; --write adds it and re-pins the count. Safe to run again after a merge."""
import collections, glob, os, re, sys
write = '--write' in sys.argv
rd = lambda p: open(p).read()
ids = lambda p: set(re.findall(r'northstar\.app:([a-z_]+\.[a-z0-9_.]+)', rd(p)))
old, new = ids('test/fixtures/orders-design/app.authored.json'), ids('apps/web/release/app.authored.json')
KINDS = ('entity', 'query', 'operation', 'surface', 'relation', 'permission', 'field')
gone = sorted((i for i in old - new if i.split('.')[0] in KINDS), key=len, reverse=True)
# a full id, or a retired operation/permission/surface name on its own
full = re.compile(r'(?:northstar\.app:|\$\{ns\}:?|ns \+ .)(' + '|'.join(map(re.escape, gone)) + r')\b')
names = {i.split('.', 1)[1] for i in gone if i.split('.')[0] in ('operation', 'permission', 'surface', 'query')}
word = re.compile(r"['\"`]([a-z][a-z0-9_]+)['\"`]")
MARK = re.compile(r"^import .*use-orders-design\.js';$", re.M)
FIXTURES = {'test/helpers/order-entry-fixture.ts', 'test/helpers/meta-sales-fixture.ts'}
files = glob.glob('test/**/*.ts', recursive=True) + glob.glob('apps/web/test/browser/*.ts')
src = {f: rd(f) for f in files}
imports = {f: {os.path.normpath(os.path.join(os.path.dirname(f), m + '.ts')) for m in re.findall(r"(?:from|import)\s*\(?\s*'(\.[^']+)\.js'", s)} for f, s in src.items()}
reach = set(FIXTURES); todo = list(FIXTURES)
while todo:
    y = todo.pop()
    for f in files:
        if f not in reach and y in imports[f]: reach.add(f); todo.append(f)
hits = {}
# Read one by one: these only quote an old name in made-up data, or start a server that is switched itself.
FINE = {'test/agent/operations-agent.test.ts', 'test/unit/form-fill-sheet.test.ts', 'test/unit/workflow-condition-replay.test.ts'}
for f, s in src.items():
    if not f.endswith(('.test.ts', '.spec.ts')) or MARK.search(s) or '/architecture/' in f or f in FINE or f.endswith('.spec.ts'): continue
    body = re.sub(r'(?m)^\s*(//|\*|/\*).*$', '', s)
    why = collections.Counter(full.findall(body)); why.update(w for w in word.findall(body) if w in names)
    if f in reach: why['(uses an old demo server)'] += 1
    if why: hits[f] = why
for f, why in sorted(hits.items()):
    print(f, dict(why.most_common(3)))
    if write:
        rel = os.path.relpath('test/helpers/use-orders-design.js', os.path.dirname(f)); s = src[f]
        m = re.search(r'^import ', s, re.M); src[f] = s[:m.start()] + f"import '{rel if rel.startswith('.') else './' + rel}';\n" + s[m.start():]
        open(f, 'w').write(src[f])
count = sum(1 for s in src.values() if MARK.search(s)); p = 'test/architecture/built-in-orders-exit.test.ts'
pin = int(re.search(r'STILL_ON_THE_OLD_DESIGN = (\d+)', src[p])[1]); print(f'{len(hits)} without the import; {count} with it; pinned {pin}')
if write and pin != count: open(p, 'w').write(re.sub(r'STILL_ON_THE_OLD_DESIGN = \d+', f'STILL_ON_THE_OLD_DESIGN = {count}', src[p]))
```

## Script 2, reach.py
```python
# reach.py : unswitched tests that reach (through helpers) a base recorded with the old orders, or a design that takes stock at cost
import re,glob,os,sys
imp=re.compile(r"(?:from|import)\s*\(?\s*'(\.[^']+)'")
files={p for p in glob.glob('test/**/*.ts',recursive=True)}
src={p:open(p).read() for p in files}
def deps(p):
    out=set()
    for m in imp.finditer(src[p]):
        q=os.path.normpath(os.path.join(os.path.dirname(p),m[1])); q=re.sub(r'\.js$','.ts',q)
        if not q.endswith('.ts'): q+='.ts'
        if q in files and q!='test/helpers/use-orders-design.ts': out.add(q)
    return out
D={p:deps(p) for p in files}
def closure(p):
    seen=set(); st=[p]
    while st:
        x=st.pop()
        if x in seen: continue
        seen.add(x); st+=D[x]
    return seen
OLD=re.compile(r"applicationBeforeStockCountWorkflow(?:WithCompanyList)?\(|readBeforeCustomerLinks\(")
COST=re.compile(r"'(?:demandAndTakeWithCost|takeWithCost|withCost|demandAndTake)'")
res={}
for p in sorted(files):
    if not p.endswith('.test.ts') or 'use-orders-design' in src[p][:4000]: continue
    c=closure(p); why=set()
    for x in c:
        if x.endswith('application-before-stock-count-workflow.ts'): continue
        if OLD.search(src[x]): why.add('old:'+os.path.basename(x))
        if COST.search(src[x]) : why.add('cost:'+os.path.basename(x))
    if why: res[p]=why
if __name__=='__main__':
    for p,w in res.items(): print(p,' '.join(sorted(w))[:150])
```

## The 216 tests that never ran
test/postgres/approved-amount.test.ts
test/postgres/asset-lines-taxed.test.ts
test/postgres/batch-271-sections.test.ts
test/postgres/batch-271-waiting.test.ts
test/postgres/batch-272-direct.test.ts
test/postgres/batch-272-printed-months.test.ts
test/postgres/batch-272-sections.test.ts
test/postgres/batch-273-signed.test.ts
test/postgres/batch-273-taxed.test.ts
test/postgres/batch-273-waiting.test.ts
test/postgres/batch-274-units-due.test.ts
test/postgres/batch-275-joined.test.ts
test/postgres/batch-276-finish-rollback.test.ts
test/postgres/batch-276-rhythm.test.ts
test/postgres/batch-276-undo-order.test.ts
test/postgres/batch-277-kind-exchange.test.ts
test/postgres/batch-277-starter.test.ts
test/postgres/batch-277-supplier-price.test.ts
test/postgres/batch-279-lines-move-follow.test.ts
test/postgres/batch-279-stage-totals.test.ts
test/postgres/batch-279-total-holds-lines.test.ts
test/postgres/batch-280-read-and-change.test.ts
test/postgres/batch-281-approved-doors.test.ts
test/postgres/batch-281-file-off-issue.test.ts
test/postgres/batch-281-rule-of-later-link.test.ts
test/postgres/bill-price-cents.test.ts
test/postgres/bill-price-races.test.ts
test/postgres/bill-price-random.test.ts
test/postgres/bill-price-taxed.test.ts
test/postgres/billed-shares.test.ts
test/postgres/billed-stands-clicks.test.ts
test/postgres/billed-stands-free.test.ts
test/postgres/billing-rhythm.test.ts
test/postgres/booking-edges-customer.test.ts
test/postgres/booking-edges-exchange-return.test.ts
test/postgres/booking-edges-moves.test.ts
test/postgres/booking-edges-recorded-rules.test.ts
test/postgres/booking-edges-rollback.test.ts
test/postgres/build-eval-booking-slot.test.ts
test/postgres/build-eval-line-currency-and-refusals.test.ts
test/postgres/buying-orders-safety.test.ts
test/postgres/cancelled-asks-unmarked.test.ts
test/postgres/cost-home-books-rollback.test.ts
test/postgres/cost-home-first-arrival.test.ts
test/postgres/cost-home-freight.test.ts
test/postgres/cost-home-rights.test.ts
test/postgres/credit-frees-ahead.test.ts
test/postgres/credit-frees-rent.test.ts
test/postgres/credit-frees-rules.test.ts
test/postgres/credit-frees-shares.test.ts
test/postgres/credit-frees-taken.test.ts
test/postgres/credit-frees-work.test.ts
test/postgres/credit-invoice-lines.test.ts
test/postgres/credit-limit-clicks.test.ts
test/postgres/credit-line-accounts.test.ts
test/postgres/customer-own-rate.test.ts
test/postgres/customer-terms-supplier.test.ts
test/postgres/customer-terms.test.ts
test/postgres/delivered-unit-publish.test.ts
test/postgres/direct-delivery-doors.test.ts
test/postgres/direct-delivery-money.test.ts
test/postgres/first-page-clicks.test.ts
test/postgres/goods-marks-credit.test.ts
test/postgres/goods-marks-finished.test.ts
test/postgres/goods-marks-later-cost.test.ts
test/postgres/has-now-lists.test.ts
test/postgres/has-now.test.ts
test/postgres/hire-corrections-delivered.test.ts
test/postgres/hire-faults.test.ts
test/postgres/hire-right-delivery.test.ts
test/postgres/hold-edit-customer-decide.test.ts
test/postgres/holds-equal-figures.test.ts
test/postgres/holds-without-shipment.test.ts
test/postgres/item-flow.test.ts
test/postgres/job-gaps-276.test.ts
test/postgres/kept-figures.test.ts
test/postgres/kept-records-clicks.test.ts
test/postgres/kind-count-many.test.ts
test/postgres/kind-count.test.ts
test/postgres/ledger-intercompany-gateway.test.ts
test/postgres/line-accounts-credited.test.ts
test/postgres/line-host-clicks.test.ts
test/postgres/line-prices-buying.test.ts
test/postgres/lines-follow-back.test.ts
test/postgres/lines-move-agreed.test.ts
test/postgres/lines-move-credit.test.ts
test/postgres/lines-move-holds.test.ts
test/postgres/lines-move-ordered.test.ts
test/postgres/lines-move-price.test.ts
test/postgres/lines-move-stock.test.ts
test/postgres/link-later-clicks.test.ts
test/postgres/link-later-exchange.test.ts
test/postgres/link-later-follows.test.ts
test/postgres/link-later-goods.test.ts
test/postgres/link-later-papers.test.ts
test/postgres/link-start-clicks.test.ts
test/postgres/link-start-rights.test.ts
test/postgres/linked-paper.test.ts
test/postgres/loose-ends-clicks.test.ts
test/postgres/made-unit-clicks.test.ts
test/postgres/made-unit-follower.test.ts
test/postgres/made-unit-rights.test.ts
test/postgres/made-unit-undo.test.ts
test/postgres/made-unit.test.ts
test/postgres/merge-credits-owed.test.ts
test/postgres/money-asks-deposit.test.ts
test/postgres/money-asks-hire.test.ts
test/postgres/money-asks-let-go-time.test.ts
test/postgres/money-asks-void.test.ts
test/postgres/move-kind.test.ts
test/postgres/move-number-letters.test.ts
test/postgres/move-number.test.ts
test/postgres/numbers-many-most.test.ts
test/postgres/numbers-many-units.test.ts
test/postgres/one-of-several-fields.test.ts
test/postgres/open-already-takes-over.test.ts
test/postgres/own-numbering-edges.test.ts
test/postgres/own-numbering-guards.test.ts
test/postgres/own-numbering-large.test.ts
test/postgres/own-numbering-typed.test.ts
test/postgres/own-numbering-ways.test.ts
test/postgres/own-result-doors.test.ts
test/postgres/own-result-goods.test.ts
test/postgres/owner-clicks-contract-deposit.test.ts
test/postgres/owner-clicks-merge-part.test.ts
test/postgres/owner-clicks-prepaid-costs.test.ts
test/postgres/owner-clicks-ready-to-check.test.ts
test/postgres/owner-clicks-role-clerk.test.ts
test/postgres/part-for-record-clicks.test.ts
test/postgres/part-for-record-form.test.ts
test/postgres/part-for-record-hold.test.ts
test/postgres/part-for-record-races.test.ts
test/postgres/part-for-record-rollback.test.ts
test/postgres/parts-by-section-billed.test.ts
test/postgres/parts-by-section-both.test.ts
test/postgres/parts-by-section-button.test.ts
test/postgres/prices-home-own-records.test.ts
test/postgres/prices-home.test.ts
test/postgres/proof-hire-price.test.ts
test/postgres/proof-hire-rules.test.ts
test/postgres/proof-hire-staff.test.ts
test/postgres/proof-hire-stock.test.ts
test/postgres/proof-repair-bill.test.ts
test/postgres/proof2-cured.test.ts
test/postgres/proof2-hire-stock.test.ts
test/postgres/proof2-make-build.test.ts
test/postgres/proof2-repair-clicks.test.ts
test/postgres/proof2-repair-records.test.ts
test/postgres/proof3-cured.test.ts
test/postgres/proof3-long-run.test.ts
test/postgres/put-back-part.test.ts
test/postgres/put-back-rollback-again.test.ts
test/postgres/put-back-rollback-later.test.ts
test/postgres/put-back-rollback-used.test.ts
test/postgres/put-back-upgrade.test.ts
test/postgres/rate-rule-remade.test.ts
test/postgres/record-follows-billed.test.ts
test/postgres/record-pairs-booked.test.ts
test/postgres/record-stays.test.ts
test/postgres/rent-stops-stock.test.ts
test/postgres/result-marks-goods.test.ts
test/postgres/result-report-speed.test.ts
test/postgres/return-credit-left-out.test.ts
test/postgres/return-credit-money.test.ts
test/postgres/return-credit-one-draft.test.ts
test/postgres/returned-amounts.test.ts
test/postgres/returned-unit-assistant.test.ts
test/postgres/returned-unit-exchange-over.test.ts
test/postgres/returned-unit-moment.test.ts
test/postgres/returned-unit-rules.test.ts
test/postgres/role-line-clicks.test.ts
test/postgres/role-line.test.ts
test/postgres/role-papers-later.test.ts
test/postgres/role-papers.test.ts
test/postgres/role-reads.test.ts
test/postgres/sections-cancelled-again.test.ts
test/postgres/sections-one-bill-clicks.test.ts
test/postgres/sell-home-doors.test.ts
test/postgres/sell-home-shared.test.ts
test/postgres/sell-home.test.ts
test/postgres/several-units-bills.test.ts
test/postgres/several-units-joined.test.ts
test/postgres/sole-giver-clicks.test.ts
test/postgres/staff-published-assignment-part-3.test.ts
test/postgres/staff-return-credit.test.ts
test/postgres/staff-return-refund.test.ts
test/postgres/stage-bills-shop.test.ts
test/postgres/stage-bills-units.test.ts
test/postgres/start-undo-stock.test.ts
test/postgres/starting-values-billed.test.ts
test/postgres/starting-values-links.test.ts
test/postgres/starting-values.test.ts
test/postgres/step-edges.test.ts
test/postgres/step-late.test.ts
test/postgres/step-required.test.ts
test/postgres/stock-finish-again.test.ts
test/postgres/stock-finish-refused.test.ts
test/postgres/stock-finish-rollback.test.ts
test/postgres/stock-finish-share.test.ts
test/postgres/stock-finish.test.ts
test/postgres/supplier-credit-numbers.test.ts
test/postgres/supplier-credit.test.ts
test/postgres/supplier-return-no-books.test.ts
test/postgres/supplier-tax-clicks.test.ts
test/postgres/supplier-tax-goods.test.ts
test/postgres/supplier-tax-journal.test.ts
test/postgres/tasks-rental-refused.test.ts
test/postgres/tasks-rental.test.ts
test/postgres/tasks-repair.test.ts
test/postgres/three-in-one-goods-back.test.ts
test/postgres/three-in-one-long-rates.test.ts
test/postgres/three-in-one-rates.test.ts
test/postgres/three-in-one-rental.test.ts
test/postgres/three-in-one-repair-billed.test.ts
test/postgres/time-billing-invoice-type.test.ts
test/postgres/time-billing.test.ts
test/postgres/totals-kept.test.ts
test/postgres/verification-retry-3.test.ts
test/postgres/verification-retry-4.test.ts
test/postgres/verification-retry-6.test.ts
test/postgres/verification-retry.test.ts
test/postgres/waiting-stock-declined.test.ts
test/postgres/waiting-stock-doors.test.ts
test/postgres/waiting-stock-leaves.test.ts
test/postgres/waiting-stock-steps.test.ts
test/postgres/when-then.test.ts
test/postgres/whole-shops-bills.test.ts


## THE PROGRAM HALF IS READ, 29 December 09:02Z: REVISE at fcf3270dfc (claude/review-BUILT-IN-OUT-1-program). Three cures, all without a migration; rulings
1. **B1, the customer's hold: the best cure, not the least.** The general rule a company sets on its own type ("Stop at the customer's credit limit") also refuses while the customer is on hold, said in words and with the way out, whether or not a limit is set, for every type that has the rule; the same yes that lets an order pass above a limit does NOT pass a hold unless the rule says so for limits today by the same person and words (then say it in the record). The page of the customer says truthfully where a hold counts: "Stops ... where your company set the rule", by the names of the types that have it, and "Nothing reads this yet" where none has. The same for the sentence on limits. Tests: an own made-up type, the ready-made set, a type without the rule, two companies.
2. **B2** as the read says, in both places; search for every other `isStockCostSource` without `costSource` after the join of 286; the case of `lost-unit-page-cases` once on an own arrival on the shipped design.
3. **B3** words now: the rollback names finishing goods and undoing a finish; the refusal says that a type that brought goods in at a cost was taken out and can be activated again. The migration that asks who may SEE a cost goes to a packet of its own after landing (I keep it).
4. O1 and O2 into the record, in plain words; the refusal of a database from before gets one sentence for the person who installs.
5. S1 to S6 all: they are words that are not true any more.
The test half is still being read; its points come after. Order: these cures, then the join of 286 at BUILT, then CODE FINAL AGAIN BUILT-IN-OUT-1.


## THE TEST HALF IS READ, 29 December 09:12Z: REVISE at fcf3270dfc (claude/review-BUILT-IN-OUT-1-tests). It has a lane of its own: packet/BUILT-IN-OUT-1-TESTS
The first lane (packet/BUILT-IN-OUT-1) does the program half and the join of 286, and leaves the files below alone. The second lane branches from packet/BUILT-IN-OUT-1 at its newest commit, changes test/, apps/web/test, test/evidence, test lists and nothing of the program, and ends with BUILT BUILT-IN-OUT-1-TESTS; the first then merges it.
**Must (red or unproved without it):**
1. The three web contract tests (finding 1): the first two on a company's own bill list and own cost; the third with four sums, and `remaining` on a list that has it. Run `test:contracts` whole, once.
2. Finding 2: assert that the customer of a priced line is picked by the customer role; point `ph1-supplier-priced-as-customer` there, red and restored.
3. Finding 9: `agent-world.ts` brings no retired record into the assistant's registries; only a test that presses such a button imports it, as the header of the helper says. Tests on the shipped design run with the assistant that ships. Run every agent test file of `test/agent` and a dozen of the database files that use it, of different engines; the full run says the rest.
4. Finding 3, 4 and 5: a company's OWN arrival asks for the day of a lot, refuses a wrong one before anything moves, asks once; a workflow that starts from "a record is created" or "moved on": a role gained later widens no grant, a write does not outlive its grants, only a person's Retry moves a stopped run; `period-lock-commands` without the frozen design.
5. Finding 8: the census of rights, the act-at-once census and the stored releases run on BOTH designs; the others say "frozen" in their name.
6. Findings 11 and 12: a written list of names in place of the number, over all imports and started servers; it may only lose lines.
**One line each in the record, no more work:** findings 6, 7, 10, 13 (or build the two releases if it is small), 14, 17. `statement-groups` leaves the frozen design if taking the import out is all it needs.
No assertion weakened, no time or limit raised, no new suite above ten minutes. Run what you change, once.


## THE TEST HALF IS BUILT at 4f76c1ea27, 29 December 10:17Z: merge packet/BUILT-IN-OUT-1-TESTS after the join of 286. ONE CURE MORE OF THE PROGRAM (B4)
**B4, found by the test `role-sends-prices`: a cost that somebody typed on an item is told to nobody, the owner too, until the company has a type that brings goods in at a cost** (`NO_COST_SOURCE`, `item-costs.ts`). With the old orders in every company that state never occurred; now it is the first day of each new company: the owner types 20.00, and the page, the import's review, a price made of it and the price list say it is not theirs to see. RULING: while a design has no source of costs, the read is held by whoever holds the OWNER's seat of that company (or every right, if that is how the owner's reads are answered today), and by nobody else; no new right, and nobody who sees no costs today sees one. As soon as a source is there, today's rule stands alone. The same answer on every way (page, list, search, paper, export, calculated price, assistant). If it cannot be done without a function or a migration, stop and push QUESTION FOR THE ORCHESTRATOR with the smallest way.
Tests: `role-sends-prices` whole, without an arrival made first; the owner reads and a role with item rights does not; an arrival comes and the owner without its right no longer reads by this exception; an opening stock with a cost before any arrival. A control for "nobody else".
Its other points for you: regen after the merge; new names in `built-in-orders-exit` with the reason; the numbers of `shipped-design-censuses` if 286 changes the design. Then CODE FINAL AGAIN BUILT-IN-OUT-1.


## THE TEST HALF IS READ AGAIN at 4f76c1ea27, 29 December 10:19Z: one small must and one new file (claude/review-BUILT-IN-OUT-1-tests-2). For the TEST lane, on packet/BUILT-IN-OUT-1-TESTS
1. MUST: each of the two `stored-release-reads` files calls `test(name, run)` itself (the helper gives name and function), so that the counter of reached files sees them and the two `READ-RIGHT-1` controls can be reproduced; run both controls.
2. ONE NEW TEST FILE on a company's own arrival, on the design as it ships, from helpers that exist, for the four claims that now stand on the frozen design alone: scrap and a count of goods that are held for a record; freight that comes after a count or a loss; two people adding the same freight bill at once, and a take or a void beside it; two people moving the last piece. Amounts by hand to the cent, books balanced after each. If one is red, that is a fault of the program: do not cure it, push FOR THE ORCHESTRATOR with the numbers.
3. Correct the sentence about the 91 free fields (nine are changed without a yes, held by name). The smaller gaps of the review's table: one line each in the record.
Then BUILT AGAIN BUILT-IN-OUT-1-TESTS. The first lane may join 4f76c1ea27 meanwhile and takes the new head by one more merge.
