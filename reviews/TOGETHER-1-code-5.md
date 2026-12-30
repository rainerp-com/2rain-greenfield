Verdict: ACCEPT
ceaf163e6214c70c79f13d2135c330b396858ff0

Read: the difference 06417e4859..ceaf163e62, with git only. Nothing was run; what the record says of runs and times is not checked.

## Musts
None. M5 is cured by cure (a), as ruled.

## Shoulds
1. **An invoice that never became a bill goes silent when its kind is taken off for good, between two companies that have no bill of that kind.** It stands in the limits of the record; the reader of the report is told nothing.
   - Case: North bills West 1,000.00, their first, no bill there yet. Sales to outsiders 5,000.00. Shown before: 6,000.00, and "North billed West 1,000.00 with INV-9, and no bill that stands was made from it there". Then the kind is taken off: still 6,000.00, and no sentence. An unused credit between such two goes the same way.
   - Why it is no must: no figure changes, this cure did not bring it (the version before was as silent), and it ends as soon as the same invoices become another type of bill. Between two companies with at least one bill of the kind it is named.
   - Cure, small: where a naming stands between two of the companies (0385), ask also for every kind that is linked between ANY of the companies in the report; in 0408 (`there`) the same beside "declared". Without any link at all: one sentence that no kind of invoice becomes a bill now, so an invoice without one is not named. Test: a third company with one invoice, in `together-kind-off`.
2. **The time of the new question is not measured**, and the record says so. It is a search for the kinds among the links, but it asks the gate of all companies once more (now four times for a report, and again for a compared period). Measure it once with 2,000 links and seven companies when the suites run at the join.
3. The 7.4 s and 0.8 to 1.1 s for 42 pairs were measured on the text before. "Declared" is asked in another place now (inside an OR). By reading it is still worked out once, not for each pair; the same measurement as in 2 would show it.

## For the joiner (complete; replaces the lists of `-code-3.md` and `-code-4.md`)
Heads: main b8ffbb94cf (migrations to 0420, suites to 880, surface readers to 309), packet/BATCH-293 2e3c1d9a20 (0425, suites to **888**, not 886, surface readers to 311). Look again on the day.

**Lost without a conflict:**
- **`staff_member_closed_part`.** 0409 states it from 0407's text and one `eachCustomer` line. Main stated it last in 0415. Renumbered as it is, 0409 opens again what 0408 to 0415 closed. Take 0415's text and add the line. CURRENCY-1 states it too, in a 0415 of its own: whoever comes last carries all lines.
- **`package.json`:** two suites with one number are two keys of one name; the second wins without a word.
- **`source-beside-run.ts`** asks one company (`companies: [now]`), on main and on 293. A source over several companies must be refused beside another one, or be asked in each.
- **`companies-together-rights.test.ts`** merges by itself. Its maker of the gateway needs `readBetween` with `pairs`, `unread`, `gone` and `costed`. It counts connections: the right ends before the THIRD now. Whatever adds a read before it moves that number.
- `createCompaniesTogetherGateway` is made in `serving-gateways.ts` here and in `composed-application-runtime.ts` on main. The merge keeps the one here; check that there is one, and that `answerTogetherOf` still gets it.

**Numbers:**
- 0408 and 0409 go behind the last number together (0426 and 0427 behind 293, if nothing else took them). 22 older control files name 0409 and conflict: point them at the new file and run them; they were not run on this branch.
- Suites 859 to 863 of this branch: 859 to 877 are taken on main. New ones above the highest: headers of the tests, `package.json`, `run-matrix.sh`, `reachability-producers.ts`; `ci.yml` by the scripts, from main's. 863 is new and long (480 s by its own estimate, two approvals of a large design); 862 holds three files (about 390 s).
- `DOCGEN_LINE_CUSTOMER_SURFACE_READER` is 293 here: the next free one above the highest (311 on 293).
- `CLASSIFIED` is 2680 here: count again.

**Conflicts, and what each needs:**
- `reader-rungs.ts` and `line-host.test.ts` (new since the last list): keep both sides' readers.
- `source-report-words.ts`: "of the companies you may read, as one" from here, inside main's sentence for a source beside another one.
- `engine-source-reads.ts`: `ownTime` from 293 stays; `partly` stands here already in `Said`, for statements too, so the second one under `rows` goes.
- `source-report-run.ts`: `seen` is exported on main; `limited` united over the companies; `askIn` for every maker of a run; `taken.stocked` inside `pressed.one`.
- `closed-parts-kept.test.ts`: both lists. `engine-one-list-away.test.ts` (new, with 293): both exceptions, `REPORTS_OF_THEIR_OWN` and `PARTS_ONLY`.
- `db/schema.snapshot.json`: made again, last.

**Reads this branch leans on, changed on main:**
- `ledger_source_lines` was dropped and made again in 0417 with one more column (`marks`). This branch asks for its columns by name, so it goes on working. If somebody states it once more, keep the names. Main's marks are not in "Posted lines of several companies"; that is a wish, no fault.
- `stock_cost_right`, first stock and finish cost (0413, 0414): run `together-goods` once behind them, with goods brought in as first stock.

**0408, for whoever changes it:**
- It says the rule of `intercompany_pair_may` by itself, but asks "declared now" only where no link stands. Change both together, and keep that difference, or M5 is back.
- Seven arguments; REVOKE and GRANT name them all. With `asked` empty it answers another shape (`kind: links`).
- CURRENCY-1: `home_amount` for sold and bought, for kept and for the credits; `used`, the total of an unused credit and `unbilled` are in the paper's own currency. `currencyDifference()` takes no arguments.

## Answers
**1. Is M5 gone? Yes.** The kinds come from the links that stand, in the program (`readBetween`) and in the database (`there`), by the two types. By hand, from the test:
| | Sales | Costs | Stock |
|---|---|---|---|
| Outside 5,000.00; work 1,000.00 less 100.00 credited on both sides; goods for 600.00 billed at 1,000.00; two invoices without a bill, 300.00 and 70.00 | 5,370.00 | 0.00 | 600.00 |
| The kind taken off | 5,370.00 | 0.00 | 600.00 |
| Another type of bill for the same invoices | 5,370.00 | 0.00 | 600.00 |
| The 300.00 billed under the new type, and 200.00 more | 5,070.00 | 0.00 | 600.00 |
| As it was at 06417e4859, kind taken off | 7,270.00 | 1,500.00 | 1,000.00 |

The test takes the kind off as a person does: saved, approved, live. The rows are the same, and the sentences to the letter, but for the one about what is owed.

**2. Left out without a word, or counted twice? No**, but for should 1.
- One invoice with a voided bill of the old type and a new one of the new type is one paper with both bills; what both posted is summed.
- An invoice without a bill is looked for by its own type, so two kinds name it once. Credits are looked for by the type of each bill (`billTypes`), no longer by the type of the last one: that would have missed the credits of the old bill.
- Unused credits: one row for each credit, also when two kinds share its type.
- A link of a declared kind made between the question and the read is in, because declared kinds are asked for every two companies.

**3. Seen by somebody without the right? No.**
- The same rights as before, in both companies: both types, their lines, every credit and every use, no hidden field, no "only their own". The program asks, the database asks again.
- Who may not read the old kind finds the whole pair unread, also for the new kind. That is right: a part would be a wrong figure. The sentence has no number, no amount and no name of the kind.
- That sentence now names a pair for a kind that is off only where links stand. Whoever sees it reads the books of both companies, and 0385 told them the same before in its sentence about what is owed.
- The answer "which types are linked" goes to the program only, behind the gate of the statements for every company named. A company of another customer is never in it.

**4. Slower than its limit? Not by reading.** The question has its own snapshot and its own two seconds. If it does not come back in time, nothing between the companies is taken out and that is said; never a part. Shoulds 2 and 3.

**5. The controls redden for their own reason.** All 33 find their text exactly once. `t2-kind-taken-off-asked` and `-read` give the figures of M5 itself (7,270.00); the later names carry the same 1,900.00 on, and the last two see a pair that is no longer unread. `t2-credit-used-elsewhere-said` names three now, and the third has its own reason: the balance is nothing after 60.00 paid out and 90.00 used, so 60.00 would go unsaid.

**6. What is owed after a kind is taken off** (0385, older): both sides stay in, the sentence says so, the balance sheet still ends at 0.00. Named in the record as ruled. Worth a small packet of its own, no reason to hold this one.

**7. The record is true.** It says what was not run and not measured. No new function, table, right or login; RULE ZERO holds: no page, list or button by hand, no type named. `gone` is left only for a type that cannot be read at all, told only to who may read both; I found no change in Customize that takes the paper kind off a type.
