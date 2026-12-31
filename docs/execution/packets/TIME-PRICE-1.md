# TIME-PRICE-1 — a price for a block of hours, when a repeating fee ends, and a bill line worked out from the other lines

Status: BUILT
CI tier: pull request
Branch `packet/TIME-PRICE-1` from `packet/BATCH-296` b20d36da9, with `packet/BATCH-301` a7c40bb54 merged in. Critical: money, one migration.
First read: REVISE at 88e770dcc (`claude/review-TIME-PRICE-1-1`). Cured, both musts and all four shoulds; the difference is read again.

## FOR THE OWNER
**What a company can say now, once you open it.** Without these choices no page, date or bill changes.
1. **A price for a block of hours.** A studio at 30.00 an hour, 80.00 for 4 hours, 140.00 a day: 3 hours cost 80.00, 5 hours 110.00, 9 hours 140.00. A started block counts whole; the cheapest mix is taken, and the page says why.
2. **What ends an amount that repeats:** a day on the record (that day is still charged), the first thing back, all things back, or the agreed end, as today. Six lockers at 5.00 a week, agreed for two weeks, last key back on day 17: 15.00, and the bill says “Ended on 18 Jun, 14:05, when the last of 6 was back.” A thing recorded as lost ends it too, and the bill says “was lost”.
3. **A line worked out from the other lines of the bill:** 6 % small materials on 500.00 is 30.00; 2.50 for each of 8 hours is 20.00. It has its own tax code, follows the other lines, is left out where a person typed such a line or an agreed total stands, and goes back with the lines it came from.

**New in the database:** one function, `platform.billing_things_back`: of what was handed over for some records, how many things are back, when the first and the last came back, and whether those two were lost. It names no thing, booking or person. Changed in place, from the text that stands: the two functions that hold what waits for its review. No table, no right, no setting, no login. Checked against `db/schema.snapshot.json`.
**Stays closed** in the real sign-in, each by its own word, alone and in a set of changes: `blockHours`, `serviceEnds`, `workedOut`. Opening them is your yes. Until then no form offers them; the assistant drafts them where they are open.
**To know:** a credit typed by hand that takes back a line, but not its part of a worked-out line, is refused with the exact amount to add.

## RULE ZERO
Which blocks make this, and can a company build the same in Customize without us? The price rule (`addRatePlanVersion`, `bindRatePlan`) and the bill button (`declareDocumentGeneration`, what its lines are), each with one more answer, on any record type a company makes. No page, block, kind of change, login or right is new; no engine knows a page.

## How it works
- **Block:** a sixth price period, `hourBlock`, with its hours (2 to 23, one size in a rule), in the exact search for the cheapest cover (`cover.ts`).
- **End:** the service of a rule that holds only repeating amounts ends at that moment (`service-end.ts`), so periods, bills and corrections go on as they are. Things are those of the record and of its lines; an exchange is no return; nothing handed over: the agreed end. The moment, its cause and the count stand in the evidence and the draft; Issue asks again, and so does the reader of what is not billed yet (`unbilled-lines-read.ts`).
- **Worked-out line** (`worked-line.ts`, `worked-lines.ts`, `worked-credits.ts`): part of the rules of any bill button. It counts the lines of the record on the SAME draft, so one currency, and never a worked-out line. Each press settles it; Issue refuses a draft on which it is out of date. It keeps what it counted, so credits add up to the last cent in any order. Rounded once, half a cent to even.
- **Calculation v6** only for a plan with 1 or 2 (ADR-0083); every other plan keeps its bytes, digest and version, and every issued bill its figures.
- Provisional numbers: migration 0466, readers 326 and 327, suites 930 to 933 (one after the other from the highest here). The migration goes after every one that states `staff_member_closed_part` or `staff_part_waits` whole.

## Not built, and limits
- Two sizes of block in one rule; a percentage over rent and other lines together (a price rule has percentages of its own time); worked-out lines on a button that bills a customer for each line.
- Several booked together as one amount are one thing: back when all of them are. The approver reads it.
- An amount an hour names no currency: it is in the currency of the bill, and the approver reads it.
- An amount an hour does not count lines billed in shares or from stock, nor the hours a correction adds to time that is billed; the press says so.
- A worked-out line cannot be dropped for one record by deleting it: the draft is then not issued. A person types a line of that kind, or the percentage stands on the record and is 0.
- No form of Customize offers the three choices yet; the form for the other rules of a bill keeps a worked-out line. The form for prices has no weekly fixed amount; a rate plan has.
- The runtime login can ask for the moments of return of records it names, as it can for their bookings; the pages show them only on the bill.

## Checked
- **Figures:** the search for the cheapest mix against a slow plain one over random times and prices, over 50,000 times while building and a smaller set kept in `time-price.test.ts`; the worked-out line against a slow count 20,000 times, and 4,000 random rows of credits that each give back exactly all of it.
- **By clicking** (the page’s own forms on PostgreSQL): prices, Generate charges, Bill time and the credit button. The page says before the bill what the bill then says.
- **PostgreSQL, all green after the join with BATCH-301:** 7 files of this piece (two new: a thing that is lost, beside what is not billed yet; goods back with a worked-out line); `closed-parts-in-sets`, `application-grants`, `migrations`, `trust-substrate`, `standing-authority`; neighbours `docgen-bill`, `time-billing`, `credit-ahead-press`, `return-credit`, `lost-of-several`, `collect-says`, `currency-money`, `currency-parts`, `currency-uses`, `home-currency`. The first round ran ten more.
- **Not run here:** one test of `repository-hygiene` and three of `dependency-boundaries` need real Docker; `check-records.sh` needs the whole history. Whole suites are GitHub’s.
- **Found by the join and cured:** the name check of `pnpm lint` was red since the first round (shared code spelled a document’s names); the text of a worked-out line was missing from what a design writes into; a step of a workflow could write the text such a line takes its tax code from.
- **Controls:** eleven in `test/evidence/TIME-PRICE-1.expected-red.json`, each run red for its own reason and restored; one had survived and showed a missing case (one key back, one out), now a test. Six older controls name the moved text; all six run red again.
- **Speed**, before and after: bill 95 lines 0.28 s and 0.29 s, issue them 0.43 s and 0.45 s, page of the record 0.20 s and 0.18 s; an order with 60 keys: page 0.21 s and 0.22 s, Generate 0.13 s and 0.14 s. Asking what is back takes 12 ms among 200,000 booked records.
- Both type projects (the PostgreSQL one needs `--max-old-space-size=7168` since BATCH-301), lint with its name check, prettier, `regen-shared --check`, `check-expected-red`, language coverage, 91 unit and integration files, the architecture files that name what changed.
- **For the joiner:** this piece changes `docgen-bill.ts`, `docgen-collect.ts` and `docgen-time.ts` by two lines each (`inTaxCatalog`, `taxOfLine`); `test/helpers/last-function-text.ts` is the text of BATCH-303.
