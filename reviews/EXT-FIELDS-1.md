Verdict: REVISE
d9c409f1294a452fd16e7f0dbb9f3a09a08bbf91

Read against `packet/BATCH-263` 088454c48, by reading only; nothing was run. An earlier ACCEPT on this branch was for 0c0b6374a, before money on a customer could be billed. The billing itself is sound; two gaps are left, both small to close.

## Blocking

**B1. The customer's rate can be read from a stored total by a person who may not see it.**
- Where: `packages/runtime/src/agreed-prices.ts:96-103` (`workedOut`). It looks for a hidden field in a formula's `expression` and `pricing` only. A stored value that reads a total of the record's own lines is compiled as `{...field, totals}` (`line-totals.ts:4463-4485`): the expression names the total's ID, and the line amount that is added up stands only in `totals[].aggregandFieldId`. That key is never read, so the taint stops there.
- Scenario: an owner-built "Day sheet" has lines "Hours", each line with its own link to a customer. Line "Rate" = [Customer].[Own hourly rate] (85.00), line "Amount" = hours x rate, and "Sheet total", a stored money field of the sheet, = sum([Hours].[Amount]). A clerk without the price list reads opens a sheet with one line of 3 h. Rate, Amount and a total worked out on read are "not shown to you". "Sheet total" shows 255.00, on the page, in the list, in reports and to the assistant. 255.00 / 3 = 85.00.
- The approver was told otherwise: "Only people who may read price lists see it, and what is worked out from it" (`render.ts:2500`). The form says the same.
- Fix: add `field.totals ?? null` to `from`. That one change covers sums, lowest and highest.
- Test: this release, asserting that "Sheet total" is withheld in get, list and the answer of a save. Add a control that takes `totals` out again.
- Same cause, two more carriers. A button that copies a stored amount into another owner record (`document-generation.ts:485-520` admits a stored formula field as source) and an owner's calculation (logic block) that reads the rate and sets another field both leave the amount in an ordinary field everybody reads. Either follow them too, or make the two sentences true: "a copy made by a button or by a calculation of your own is shown to whoever opens that record". An invoice line must stay readable; do not hide that.

**B2. A rate typed in CAD comes back, and is billed, as USD.**
- Where: `packages/customization/src/label-key.ts` (`otherType`) gives a re-added field a fresh identity only when its PostgreSQL type differs. Both currencies are `numeric(18,2)`, so the old column and its values are used again. The shared cause was N0 of the earlier review. It was left open there because nothing billed the amount; commit 4f85413d7 now does.
- Scenario: "Own hourly rate", always CAD, 85.00 on some customers. The change is rolled back. Later "Own hourly rate" is added again, always USD, with the button "always USD". Those customers now read USD 85.00, and 3 hours draft as USD 255.00. Nobody typed that rate and no sentence in the approval says that old amounts return.
- Fix, the smaller of: a money field whose column exists and is not in the live release always gets a numbered key; or refuse it by name; or, at the least, the approval text says that amounts typed earlier under this name return and are read in the new currency. This touches the shared rule, so the orchestrator may give it to another packet. In that case it must be in the record as open, before a first customer uses this.
- Test: add in CAD, type 85.00, roll back, add in USD, read the customer: empty.

## The questions asked
- **Which rate wins:** the owner's own formula decides (own rate, else the list). An agreed 0.00 is kept as 0.00. If the button reads the customer's rate directly and there is none, nothing is billed and it says why. The invoice line says "3 h at CAD 85.00 an hour" but not whose rate it is (N1).
- **Other currency:** held three times. The offers keep one currency together, the declaration refuses a fixed amount in another currency by name (`document-generation.ts:1876-1889`), and a stored value through a link needs the same fixed currency as its target.
- **Later changes:** issued bills do not move; tested. Running jobs do, see N2.
- **Rounding:** once per line, half cents as before; no new site.
- **Forged requests:** posting records, built-in fields, required fields and links to one company's record are refused again by the compiler. The old N1 (a forged link from a goods receipt) is closed, with a control.
- **Who sees it:** page, list, sort, filter, report, link label, on-read totals and formulas over them, and the answer of a save all pass the one gateway rule. Three reads in one same company are asked. Fails closed. Only B1 gets past it.
- **Existing apps:** no release file, migration, right, role, account, tax rule or shared setting changes. Without an added amount on a customer, item or location the rule finds nothing and asks nothing. Other companies are not touched.
- **PRICE-KIND-1:** no second price store: this is a field, a link and a formula. "Own rate before the list" agrees with the ruled order. No engine file is shared (join notes).
- **LOOKUP-KEEP-1 can build on it,** with one duty: a value it copies from a hidden field lands in a typed field, which `workedOut` does not follow (it reads neither `resolvedValues` nor `defaultFrom`). It must add its own source there, or the copy shows the rate.

## Not blocking
- N1. PRICE-KIND-1's ruling wants the page and the draft to say which price was used and from where. Here three fields on the job show it to those who may see them. Say in the record that a rate by formula does not name its source.
- N2. "Hour sold at" is stored on the job and read again at every save of the job. The customer goes from 85.00 to 90.00: a job nobody saves bills its open hours at 85.00, an identical job on which somebody corrected a note bills them at 90.00. The approval says "read at each press, so time clocked before a new rate is billed at the new one", which is not true for a rate field that is a stored formula. Add that case to the sentence, and one test for each job. LOOKUP-KEEP-1 is the real answer.
- N3. A rate added as a decimal number instead of Money is shown to everybody in every company and bills in any currency the job names. The form warns ("Use Money ... for a price"); the drafter's guidance (`ai-draft-kinds.ts`) does not. Add the same sentence there.
- N4. "Always CAD" bills CAD even when the job's own Currency says USD. The amount is right and the description says so; the job page does not.
- N5. Merging two customers: the kept one keeps its own rate, or none. A duplicate with 85.00 merged into a customer without a rate goes to the list price (95.00). The page says only "its own fields stay as they are". One line naming a differing or lost price would do, shown only to those who may see it.
- N6. A person who may edit customers but not see the rate can still set it with a crafted request, blind. Same as item costs today; name it in the record.
- N7. The fixture's formula reads a negative rate as "no rate" and bills the list. Harmless, but -85.00 is typed by mistake, not meant as "none".
- N8. The record still describes the older slice ("BUILT", no word on billing, on hiding or on the last six controls). To be rewritten after the fix.

## Controls
All 12: each `original` is in its file exactly once, each names its kill, and each removes or turns round the check it claims. The five older controls that were re-aimed keep the same protection.
Missing: one for B1; one for the new rule in `line-totals.ts:2960` (money whose record names its own currency is not read through a link). I found no test that names that sentence, and it guards a wrong currency.

## Join notes
Shared with PRICE-KIND-1: `render.ts`, `ai-draft-kinds.ts`, `customize-screen.ts`, `package.json`, `ci.yml`, `run-matrix.sh`, `reachability-producers.ts`, `repository-hygiene.test.ts`. No overlap in the billing engine. Shards 302, 303 and 304 are provisional.
Its customer prices live in rate tables, this one on the customer. A company that uses both for hours has two places to look; the record should say so.

## Not verified
Any run: tests, controls red, types. B1 and B2 are traced in the code, not reproduced. That values survive a rollback is taken from the earlier review. Import of a customer file with the rate column, printed papers and the text of a refused step were not traced. A server running older code on such a release would show the rate, since no reader number was raised: I did not check whether that can happen in a rollout.
