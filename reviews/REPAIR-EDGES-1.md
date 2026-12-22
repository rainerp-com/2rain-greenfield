Verdict: ACCEPT
3e4c1a27d61b271bdf3d9a0cd1af594fc23b8015

Independent review, round 2, by reading only. Range: ff79a8b61..3e4c1a27d (four commits, no merge, no migration, no grant). Round 1 (REVISE at ff79a8b61) is in this file's history.

## Blocking defects
None.

## Round 1 findings
1. **Blocking: a removed line lowered the invoiced amount. Closed at the cause.** `linesOf` no longer goes through the record's live lines. It finds the invoice lines by the billing key, where every Bill button stores the record's own ID in fourth place, and by the record as a stored source.
   - Removed or archived lines: the key does not change, so 165.00 stays 165.00.
   - Retired button, or a line table hidden from the page: the key names the record, not the button. The invoice type may be any the release still has; one it no longer has gives "not shown", never a lower figure.
   - Line moved to another record: a line's update carries no links, so this cannot be done by editing. If it ever could, the key keeps the record that was billed.
   - Voided and billed again: a void releases the old row and released rows are left out. Only the new invoice counts, and the invoice's own state is still checked.
2. **False "denied" audit rows. Gone.** The invoice, its lines and the record's lines are each asked with `previewEligibility`, which records nothing, before any read. The test counts the DENIED rows around opening the page and around the read itself.
3. **"Raised from" cut short. Closed.** It lists 50 and says "And 30 more." It reads four at a time.
4. **Same words before and after billing. Closed** for anybody who may not read the invoice type a button or price rule bills to, and for anybody who may read no invoice at all. The answer is given before anything is looked up.
5. **Retired button beside another one. Closed** by finding 1.

## Can the new way count wrongly?
- **Twice:** no. The two searches are joined with UNION on the invoice line, and one line has one stored row.
- **Another record:** no. The record type is matched at the start of the key and the record ID in its exact place, not anywhere in the text. A collected record's key has another shape and is found by its stored source instead. A line that both names and is billed from the same record appears once.
- **Another company:** no. The key search takes the page's company, a record's stored company cannot be changed by an edit, and each invoice is still read in that company through the person's own query.
- **Anything the old way found and the new one loses:** I looked for it. A collect button and a rate plan both refuse line tables (`document-generation.ts` `isLine`, `billing-binding.ts` `isLine`), so a line is billed only by a Bill button, whose key holds the record.
- **BILL-TAKEN-1's keys** (`$taken`, record type, line table, record, line, slip line) also hold the record in fourth place and are searched already.

## Tests and controls
All 12 controls: the text to replace occurs once, and the expected message and test name exist. The six new ones remove what they name.
- `invoiced-removed-line-forgotten` does not put the old code back; it cuts the list to the number of live lines. It gives the same wrong result and fails on the right message, so I count it as genuine.
- The removed-line test goes through the served page and the real stored rows, first one line, then both.
- The retired-button test takes the buttons and tables out of the release the reader sees; no release is really published without the button. Enough, because the stored rows do not depend on it.
- The "53 records" test answers the stored link itself; the words "And 30 more." have a unit test.

## Not blocking
- N1. **Speed.** For each view of a record's page the key search reads every billed row of that record type in the company, then keeps this record's. A company with 50,000 billed job lines reads them all on each job page. The answer is right, but it grows with the years. Before large customers: an index or a reader on the record's place in the key (a migration), with a timed test.
- N2. A supplier's bill raised from the record that the reader may not open still turns "Nothing is invoiced" into "not shown", so its existence can be guessed. The record lists the related gap (note 6 of round 1), without an amount or a name.
- N3. The same holds for an invoice type that only a retired button billed to, if the reader may read other invoice types. Also listed.
- N4. Somebody who may read no invoice now sees "not shown to you" also on record types nothing ever bills. True enough, only a little odd.
- N5. Rate-plan billing on a child record also counts on its parent, and the panel does not say so (unchanged from round 1).

## Join notes
- Shard 203 is provisional. `line-stock-position-read.ts` now exports `inBatches`; BILL-TAKEN-1 edits the files around it.
- If a later packet changes the order of the parts of the billing key, `record-invoiced-read.ts` must change with it: the fourth place is written there by hand.

## Not verified
- Nothing was run: no test, control, typecheck or CI. The lane reports `record-invoiced` 1/1, all 12 controls red and restored, and unit core not run again after the fix.
- Page time with many billed rows (N1).
