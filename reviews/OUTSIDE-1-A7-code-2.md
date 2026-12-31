Verdict: REVISE
27f217541133608fac597d0465335c20601c7445

The second read, with git only: the difference from 8541221128 and what it touches. Nothing was run. Both musts of the first read, the ruling on the share and shoulds 1 to 6 are cured in the code. One must is left. It came in with the cure of must 2 and is small.

## Must

### 1. A credit of the lines of ANOTHER bill lets one payment carry two records
`packages/postgres-provider/src/paid-amount-fact.ts`, `paidForIt` (`const settled = bill.owes <= 0n && bill.loose === 0n;`), with `packages/postgres-provider/src/bills-paid-fact.ts`, `usesOn` (`source.credits ? 'byLine' : 'loose'`).

Where nothing is owed and no loose credit stands, a record gets its own lines whole (`left = its`), and what the others claim is not taken off. That is safe only if every credit used on the bill took back lines of THIS bill: then the lines are lower by as much. `usesOn` asks only what TYPE of credit it is. A credit of invoice lines may be used on any open bill of the same customer and currency:
- the engine checks the customer, the currency and what is left, nothing else (`open-item-capability-executor.ts`, the lines of an application, from 5226);
- the refusal `creditUseOverInvoice` even advises it: "use the credit on another invoice";
- the database counts such a use on the other bill (0241 and 0297, `open_item_invoice_credits`, the second loop).

Case: visits One and Two, 100.00 each, on one bill of 200.00; each asks 100.00. The customer has a credit of 100.00 on a line of an older bill. The office uses it on this bill, and the customer pays 100.00. Now owed 0, `byLine` 100, `loose` 0, so `settled`. No line of this bill was credited, so for One: least(100, 100, 100) = 100.00, and for Two the same. One payment of 100.00 carries both, and both go out. If the older bill was never paid, 100.00 stays owed there with the goods of both gone.

With an ordinary credit of the same size both are refused (the test "a credit that names no line"). The approver and the record say the same: a credit that names no line of such a bill stands against this one. Before this difference both were refused here too.

Cure: count a use as `byLine` only where its credit note names this very bill (the note's `credits.invoiceRelationId` is the target of the use); any other use is `loose`. Then `settled` is false, the strict way holds, and the refusal says why in words that are there already. The share does not move: it takes off `credited + loose`, the same sum. With it:
- one case on PostgreSQL: a credit of a line of an older bill, used on a bill of two visits, the rest paid; neither visit goes. Seen red on 27f2175411 first;
- one control that takes the new comparison away, red by that case;
- the case "a credit on the line of another record" stays as it is.

## Shoulds

1. `test/postgres/paid-amount-workflow.test.ts`, second case: the yes goes through because the amount is set to 0.00. With 500.00 held for the job it would also show that a workflow's proposal passes once it is paid.
2. The case "a credit that is held is no payment": only a hold funded wholly by a credit is tried. One hold funded by both (200.00 of money, 300.00 of credit) would prove `least(funds, money)`, if the form can make one; if it cannot, say so in the record.

## What holds

- **RULE ZERO.** No type, page or trade is named. Tested on made-up jobs, visits and plonks.
- **Must 1 of the first read.** For an amount only the live uses of a document of money received count. What Customize can make as a payment posts to cash or undeposited funds alone, so no real payment is left out. A write-off, an ordinary credit and a line credit are each tried with a part paid.
- **Must 2.** The others claim their lines with their tax, less what was credited on them. Cases (a) and (b), a cent of rounding, two codes on one bill and the credit on the record's own line are tried. Apart from the must above, two records on one settled bill never count more than was paid, but for the cent of rounding the record names.
- **The tax** is asked of `tax_credit_fit`, which the role may call already. It only reads and stores nothing. It never meets more lines than an issued bill with tax can have (500), nor one below nothing: the issue refuses both.
- **Lock.** Uses, lines and credits are read after the bills are held; issuing or using a credit needs the same bill, so it waits for the end of the action.
- **The share, f00d809403,** changes one formula and one sentence. Billed 1,000.00 with an ordinary credit of 500.00: 0 %, 50 % and 100 % come out as ruled; a bill taken off whole leaves nothing to pay. Every other answer is the same sum as before. Held money from a credit note still counts for a share, as ruled, and the record says so.
- **Held money** counts as far as a payment funds it; the refusal names what came from a credit note.
- **Whose money:** the price rule's own link is taken, the approver reads the link by its name, an empty customer is said, a currency beside a field is refused.
- **Who is told:** the new figures (credited since, taken off, held from a credit) stand behind the same rights as the others. Without them a person reads one sentence with no figure.
- **Another company and a workflow** are tried. Reading by company stands in the question itself, with a control.
- **Controls:** the changed and the new ones find their text once in the file they name, and break what they claim by reading.
- **No migration,** function, login, right, table or setting. Still closed, under `kind = billsPaid`.

## For the join (302 lands inside 303)

Ten files conflict with packet/BATCH-302 at fa34b04ec4: `ci.yml`, `package.json`, `run-matrix.sh`, `move-condition-schema.ts`, `reader-rungs.ts`, `record-fact.ts`, `bills-paid-fact.ts`, `company-rule-pins.json`, `reachability-producers.ts`, `line-host.test.ts`. The section "For the join" of the first read stays true. New:
1. `bills-paid-fact.ts`: keep `text` by `trimmedText` with `export`, `export` on `units`, `least`, `usesOn`, and `holdsStill` of A2.
2. Suites 879, 880 and 881 are all taken there: all three move.
3. `creditLinesOn` has the same shape there; nothing to change for it.

## For the owner

The list of the first read stays. In place of what it says of credits: only money that came in counts for a fixed amount. A write-off or a credit note of any kind is no payment, on a bill or held. And for the older rule "so many percent is paid", a write-off or an ordinary credit now lowers what has to be paid and no longer counts as paid.

## What I could not check

I ran nothing: the must is worked out from the code, not seen in a run. The record's times, and the page by clicking, are not checked.
