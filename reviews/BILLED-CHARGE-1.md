Verdict: ACCEPT
264699060d6b0c0b30583d94b63f3cf95824992c

Round 1, by reading only, of the packet's own commits e9e125154, 6585d6326 and 264699060 on packet/BATCH-263 (088454c48). The later commit b28a53c5c changes only the record.
I found no path that silently changes an amount, bills twice or never bills. Two things should be corrected before the join (S1, S2). They refuse too loudly or are left out of the record; they do not make wrong money.
CONDITION FOR THE JOIN: the record says the four controls and the neighbouring suites are still PENDING. This verdict does not replace them.

## What holds
- **The two faults are closed at the cause.** Archive and a changed value are refused in `prepareMutationOnClient`, after calculations and logic blocks have run, so a calculated price is judged by the value that will be stored.
- **What is compared is what Collect reads.** I compared `collectedFromIds` with the cells of docgen-collect.ts one by one: customer, currency, day, quantity or its two times, price, operands, band measure, match keys, links of a formula, tax code, copied texts, words. Nothing is missing. The database compares in the column's own type, so 150 against 150.00 passes.
- **Doors.** Form, list, import, action with values, set link, merge, linked move, assistant and workflow all enter there. So do the totals refresh and the re-derive of lines after a header edit (`refreshStoredTotals`, `rederiveLine`). No direct UPDATE in the provider writes a field of a type Collect can take.
- **Race with Issue.** The press locks the row in `readRecordCompany` before it asks. Issue holds the same row FOR SHARE until it commits, and the guard's read is a new statement, so it sees the issued line. A linked move does not lock its record first when it has no rule and no calculation. There the check after the UPDATE (`assertRecordStateMove`) catches the stage, and a calculation that sets a value takes the row lock. The guard adds no lock, so it adds no new lock order (ADR-0094 point 9 stands).
- **Not refused, rightly:** draft invoices, voided invoices (`released_at`), a note, an unchanged value, a new charge after the bill.
- **Hire periods and second parts of a source.** One record type can be billed one way only (`collectProblem`, `billProblem`, billing-binding.ts:317), and Customize refuses rent on a line table. So another button's issued invoice cannot hold a collected record in an app built through Customize. See N2 for the exception.
- **No migration, right, account, tax rule, setting or reader.** An app that collects nothing returns before any query. Compiler and customization are untouched, so its release bytes cannot change.
- **Rollback, or an older process beside the new one:** nothing stored differs. The older process simply does not protect.
- The invoice's number is told only to a person who may open a list of such invoices in that company.

## Correct before the join (small, not blocking)
**S1. A move between two stages that are both NOT billed is refused, with an untrue sentence.** docgen-invoiced-guard.ts, `requireCollectedUnchanged` and `billedStageRefusal`: only the stage the record goes TO is looked at.
- Scenario: Collect bills "Delivered". A delivery of 150.00 was billed and issued, and moved on to "Filed" before this packet (or the owner later took "Filed" off Collect's list). "Filed" to "Stored" is now refused: "This record cannot leave the stage it was billed in ... Void that invoice first". It left that stage long ago, and the advice is to void a correct, perhaps paid, invoice.
- Fix: refuse only when the FROM stage is in `billableStateIds` and the TO stage is not. Both callers know the from-stage (`effect.fromStateId`, `move.fromStateId`).
- Test: a record at a later stage on an issued invoice moves on; one that leaves a billed stage is refused.

**S2. One door is left open, and claim 6 of the record says there is none.** `platform.contact_decide` (migration 0264:385-516) moves a record's stage in SQL when a customer answers on a link. It never meets `assertRecordStateMove`.
- Scenario: Collect bills "Sent" and "Approved". A charge of 150.00 is collected while "Sent", and the invoice is issued. The customer presses Decline. The record becomes "Declined", the invoice still asks 150.00, and nobody is told.
- No amount changes, and it needs a design that bills before the answer, so it does not block. Name it in the record as open. Closing it needs a migration, and it is a decision: refusing a customer's answer may be worse than telling the staff.

## The stage rule the record asks about
Refusing to LEAVE a billed stage follows the brief's rule 1 ("whether it is billable"), so I accept it. Its price: an owner who bills "Approved" and then closes charges can no longer close them, and a linked step that closes them refuses the whole press.
- The way out is to add the later stage to Collect, not to void. The sentence does not say so, and the text an approver reads in Customize (render.ts, collect) does not say that a billed record stays in these stages and cannot be archived. Add one sentence there.

## EVERY-LINKED-1 and MANY-MAKERS-1
**Neither is made impossible.** The new guard looks only at types a Collect button takes. A line table can never be one, and both packets bill line tables with "Bill lines". The guard refuses writes to the source, never a new bill of it.
- **EVERY-LINKED-1** is stopped by the OLDER guard, which this packet leaves as it was. `requireNotInvoiced` refuses every update of a line with a declared lock, whatever the field: also a new percent, and also a refresh of a stored total on that line. Smallest change:
  1. Ask it at the new place (after the values are final) and by field, with the comparison that now exists (`changedOf`, given a set of ids). In the set: agreed amount, tax code, earned day, copied texts. Not in it: the percent and "billed so far". Archive stays refused.
  2. `changedOf` answers "nothing changed" for a type without its own company column. For a line table that would open the guard in silence; make it refuse or compare without the company.
  3. A line on several issued invoices: `invoiceNamed` stops at one (LIMIT 1). The person voids it and is refused again. Name them all.
- **MANY-MAKERS-1**: a second bill button on another line table works as it is (`locksOf` goes by line table, the stricter lock wins). If it ever lets one type be both collected and billed, the reader must also say WHICH button billed the record (match the supply key). Today any issued line that names the record holds it.

## Controls
All four are genuine by reading. Each mutated text occurs once at 264699060, each kill names a subtest that exists once, and each expected text comes from the assertion that would fail.
- `bc1-write-does-not-wait-for-issue`: I checked that no second lock hides the mutation. The later read locks only when the type has a rule or a calculation, and Charge has none. A rule added to that fixture later would lock the row a second time and the control would no longer go red; say so in the fixture.
- `bc1-void-does-not-free` changes 0159, still the last definition of that function.
- Missing: no control for the stage rule (claim 1), neither in `prepareMutationOnClient` nor in `assertRecordStateMove`. Add one with S1.
- Older controls on the guard file (X5-DOCGEN-2, two of them) still match once. The changed assertions in `steps-that-stay` and `cancel-effects` weaken nothing.

## Notes, one line each
- N1. Subtest R1 says "every value ... by every door". The customer link, tax code, calculated price, times, import and merge are not in it. Add the customer (set link) and one duration record, or change the name.
- N2. An app written as a package, not through Customize, may rent on an order's lines; the order is then named on each rent invoice. If Collect also bills that order, the first rent invoice freezes it, though Collect never billed it. The supply key closes this too.
- N3. The guard reads TODAY's design. If a type is taken off Collect, its issued records are free; collected again later, an archived and re-raised one is billed twice (150.00 becomes 300.00). The record lists this honestly. It should become a task.
- N4. "Bill lines" without a lock: after Issue a line can be archived, typed again and billed twice. The packet reproduces it and leaves it. Customize's form and assistant offer no lock, so every design made that way has this hole. It is older than this packet, but it is the same loss for the customer: decide it soon, best together with EVERY-LINKED-1.
- N5. A charge archived and raised again BEFORE this packet, whose second record is not yet collected, will still be billed a second time. Nothing lists such pairs. Fine before the first customer.
- N6. The protection lives in the server, not in the database: the module role can still write the row by direct SQL. The older guard is the same.
- N7. A credited invoice keeps its record held, and the raise button then says "already raised one". To bill again, a person makes a new charge by hand. The refusal could say it.
- N8. The reader matches record type and id without the company. An id used in two companies would hold both; no number of the other company is shown.

## Join notes
Shard 302 is provisional, `CLASSIFIED` goes to 1816, and ci.yml and package.json are repacked: regenerate them at the join. `docgen-invoiced-guard.ts`, `record-state-move.ts` and `prepareMutationOnClient` will meet EVERY-LINKED-1.

## Not verified
Nothing was run: no test, control, digest check or CI. The four controls, `check:app-release` and the neighbouring suites are the lane's to show. Import and workflow were followed to the shared gateway, not further.
