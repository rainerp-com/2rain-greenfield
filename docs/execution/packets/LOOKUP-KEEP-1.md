# LOOKUP-KEEP-1 — a field that starts from a linked record, may be typed over, and stays

Status: BUILDING (accepted in round 4 at 8e7d13aa1; the controls are being run on the last commit)
CI tier: pending full
Branch `packet/LOOKUP-KEEP-1` from `origin/main` 28e63b0b0 (batches 251 to 268, EXT-FIELDS-1 in it). Critical: money. Design b40544ac1, read and ACCEPTED with rulings D1 to D7; all are built in.

Owner's answer to the earlier open question: a company may show such a price by a tick, never the cost, the mark-up or the evidence. Lane READ-SCOPE-1 builds that tick; here the price stays hidden with its sources.

## What it is
`resolvedValues` has a second kind of source, `kind: "start"`: a field, a link, a field of the linked record; and optionally a mark-up table of the owner, a lowest value (another field of the same linked record), and what applies where there is nothing (a field of another link, or a set amount). The price list kind is as it was. Customize writes it with one change kind, `declareStartingValue`, by form or by the assistant.

## Claims
1. A customer has 85.00: a new job starts at 85.00. One without: the set amount, 95.00. An agreed 0.00 stays 0.00.
2. 80.00 typed over it stays 80.00, also after other edits. The looked-up amount typed back in counts as looked up again; the field's help says so.
3. The customer goes to 90.00: a saved job stays at 85.00 and 3 of its hours at what they were; a new job gets 90.00. New bands or a new cost change no saved line.
4. Mark-up: 20.00 sells at 32.00, 50.00 at 80.00, 50.01 at 67.51, 100.00 at 135.00 or at a list price of 140.00. Two rows for one cost, a row without a percentage and one below -100 % are refused in words that name no amount. No row: the field is empty and says so.
5. A saved record is filled only when its field is empty, and never where a value may not change (D1): not while that record or line itself stands on a drafted or issued invoice; not in a write that applies an approved change; and where a lock, an agreed figure or a rule refuses what would be filled in, the save is made as before this packet, without it. A job's price that is filled in or follows its link does re-derive the job's own lines, also one on a drafted invoice without a declared lock; issue then refuses that draft.
6. The link a value came from is changed or cleared: a value nobody typed over follows, with what is worked out from it, in the same transaction; a typed one stays. A change of the other link reads no price again.
7. Page, button, step and assistant give the same, because all go through the record type's own create and edit. Nobody can write the evidence, also while the rule is off.
8. Another company's table never prices a part here. Money starts only from money in the same currency.
9. What tells a cost or an agreed price is withheld with it: the field, the evidence, formulas and totals made of it. It stays so when the rule is taken off or changed and when an older release is live again (`former-starting-values.ts` reads the rules of the releases that were really live). Made from a record type the company built itself: the amount is then shown as any other, and where it came from only to who may read that type. Every role that reads the field must read its sources, or the change is refused.
   A person who may not see the price reads "not shown to you" on a saved line, not an empty box; on a new line they may type one. "Empty" for such a value changes nothing (41.00 stays 41.00, 2 of it 82.00); what they type is stored; what is sent where no box is, is refused in words. The card and the history of an approval request withhold a proposed value where the record withholds that field, by the same question, for all fields; whoever reads "not shown to you" there cannot approve it, as a change or as an action, and may decline it.
10. An app without the rule is the same to the byte: `test/unit/company-rule.test.ts` ("customer B and customer A without a rule are byte for byte what they were before this packet") holds the release digests of three applications, and none of those pins moved. Measured besides: three more (bare, kept records, customer's own rate) have the same digest on 28e63b0b0 and here.

## Trades
Repair (hourly price, parts), rental (delivery charge of a site), distribution (agreed discount), fabrication (material marked up).

## Decisions
- An old record whose field is empty is filled when somebody next saves it (the approver reads this).
- A source with more decimals is rounded once to the field's places; an item's own prices keep eighteen.
- The two evidence fields are on the record page, on no form and in no list. Taking the rule off keeps them and all values.
- Beside a guarded amount a total was always refused; one over started values is now allowed, and is withheld on read with them.
- Invoices and their lines cannot start from a record: the platform writes them from what is billed.
- One line of text is not offered (the link shows a name); the engine can copy it.
- Closed in the real sign-in (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Limits
- Customize has no action yet that changes the link of a saved record (LINK-SET-LATER S3). Claim 6 is proved with that operation written into the design by hand.
- No claim is made for an import: none was run.
- The guard is by field, not by record: once a price started from a cost it stays hidden from people without the cost right, on new records too, also after the rule is off. The approver reads this. READ-SCOPE-1's tick is the way out.
- Approvals inside a workflow are a separate service that does not ask this on this branch and could print a guarded price. Cured in READ-SCOPE-1, which holds this packet and joins with it: the page of waiting steps asks the same question as requests on records, and gives no yes to an unseen value.
- Where a value came from, with the rule off, is told to who may read the source type in any one company, as item costs are.
- The guard after a rule is off lives in the server, not in the release: a server older than this packet serves such a release without it and shows the old evidence.
- Evidence of a value edited under an older release that has no such field is put right at the next save under the rule, not before.
- A save made without the fill (claim 5) is not told to the person. An invoice line archived by hand still counts as live, so its source is not filled: the safe side.
- Undo is typing the earlier amount back; no separate undo was built or tested.

## Company B (`company-rule-pins.json`)
Both texts were printed and compared with main. Release, assistant's prompt and approver's text: the same bytes. New are only `startingValueOffers`, this kind's schema and sentence, and its name in the list of kinds.

## Numbers
No migration. Operation reader 211. PostgreSQL shards 356 to 362. No permission, grant, account or tax. The pair list has one new part, `record.starts`: tried with every other part in both orders, no new refusal.

## Controls (`test/evidence/LOOKUP-KEEP-1.expected-red.json`, 32)
Being run on the last commit with the repository's runner, each restored. Done so far: `start-follows-a-later-price`, `start-replaces-what-was-typed`, `start-mark-ups-of-any-company`.

## Not verified
Full CI (rides BATCH-270); the join with the other pieces; no import and no real model was run.

## Test it yourself
1. In the local demo (closed in the real sign-in): Customize, "What a field starts as", choose "Hourly price of Jobs", Continue, choose "Hourly price of the Customer", type 95.00 for where there is none. Draft change, read the sentence, Approve, Activate now.
2. Give a customer 85.00 and make a job for it with the price left empty: the saved job shows 85.00 and "Hourly price comes from Hourly price of Customer". A job of a customer without a price shows 95.00.
3. Type 80.00 over it: it stays, and the page says "Typed over". Change the customer to 90.00: the old jobs stay as they are, a new job gets 90.00.
4. Or run (about 5 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/starting-values-clicks.test.ts`.
