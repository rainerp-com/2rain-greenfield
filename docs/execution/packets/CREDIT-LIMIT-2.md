# CREDIT-LIMIT-2 — An action stops when the customer's credit limit is reached

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/CREDIT-LIMIT-2` from `origin/main` 28e63b0b0. Critical: money and rights. Released from the hold by the owner on 24 December. Used by hire, fabrication, repair, wholesale; no trade word in the code.

## Claims
1. **The rule.** "Rule on an action" has a new choice: the customer's limit, what a record is worth (its own money field, or one of its lines added up) and the stages in which it counts as agreed work. Three figures count: open invoices less payments and credits; agreed and not billed; this record. Limit 5,000.00, open 3,200.00, agreed 1,000.00: 800.00 passes, 800.01 is stopped.
2. **Every action from outside into those stages asks**, also one that is a step of another record's action, and one added later. The first stage cannot count.
3. **Empty is no limit, 0.00 is nothing on credit.** What cannot be known stops in words: an amount not filled in, a record in another currency. Papers in another currency are named with number and amount, never converted.
4. **The person reads** the three figures, the limit and what is over: on the review before the yes and in the refusal. Whoever may not read one of the types that count, or an agreed rate that counts, or where another legal company's records count, reads only that the limit is reached.
5. **A person the company names may let one through:** a second action with a right of its own, and a text for the reason. The history keeps the action, the person and the reason. No new kind of right.
6. **Two at once** never use the same room: one lock for each customer, the same one the built-in Confirm takes. The second is told to try again, or reads the new figures.
7. **One rule, not two.** One module adds up the figures (`credit-exposure.ts`) and the built-in Confirm asks it: it counts the own types, they count it.

## The design read (ACCEPT with five rulings), each built and tested
- **D1. Edits are asked too.** While a record counts as agreed, any write that makes it worth more, or changes its customer or currency, is refused by the same rule under the same lock; one that lowers it never is. It stands in the one place where every write of a record is prepared, so lines that are added, filled in by a button or brought back, worked-out prices and steps all pass it. 100.00 agreed, then 10,000.00: refused.
- **D2. Nobody is stopped because the rule was added.** When the change goes live, every 0 that stands in that limit becomes empty. Ten old customers at 0: no limit before and after. How, see round 2.
- **D3. The yes holds for the figures it saw.** The review gives them one name, the confirmed input carries it back, and the writer compares under the lock. If they changed, nothing moves and the new figures are shown. A press that never showed them (board, assistant, automation) lets nothing through, nor does a person who may not read them. The limit is not raised: the record counts as agreed from then on.
- **D4.** Cancelled or archived work leaves the sum at once; what is billed in part counts its rest. 10,000.00 with 40 % (its deposit too) billed: 4,000.00 open and 6,000.00 agreed; after a void 0.00 and 10,000.00.
- **D5. Without the rule nothing changes:** the shipped app compiles to the same bytes, and company B's release, choices, prompt and approver's text have the same digests. New for B are only the choice `creditLimit` in the assistant's description of `guardMove` and the sentences that explain it (both texts compared). The built-in order reads 0 as "none" as before.

## Round 2 (REVISE on 6dc9755a4), each cure with a test and a control
- **B1. A line waits for the action that agrees its record.** A write on a line holds the record (`FOR SHARE`) before its stage is read, after the line's own row as every line write does. Two connections, both orders: the second waits, then 10,000.00 is refused; ten real races, no deadlock.
- **B2. A 0 is emptied one time for each limit.** `platform.credit_limit_starts` (append only, one row per tenant and limit) keeps when, by which release and which customers. It runs after the switch in its transaction; a going live that fails at its very end leaves every 0. A later going live empties nothing, and the approver reads that a 0 now means nothing on credit. The customers at 0 are counted again at the review and at the approval ("3 now, and 2 when this was drafted"); the page after going live says how many it was in the end. Each changed customer's revision goes up.
- **B3. Every record and invoice is read with its legal company.** A dollar invoice of a company the reader may not read is not named: only that the limit is reached.
- A draft that is brought back is not asked, agreed work is. An amount or limit worked out from an agreed rate (EXT-FIELDS-1) is not told to who may not read the price lists. The reason is typed by clicking. Tests for: another customer, an action added later, the let-through as a step (refused), the built-in customer's page.
- **After the ACCEPT of round 2 (45797cb04), N1:** a going live tries the shared migration lock once before it empties a limit. Another company's storage change makes it stop and try again; nobody's save waits behind it (without the cure one waited 5.3 seconds). N2: all controls measured. The change of customer is now a pressed action, on a test operation set up by hand, because no form writes one yet.

## Decided
- With the rule on the built-in customer, "Set credit limit" says "0 for nothing on credit, empty for no limit" and may be left empty. The built-in customer's page then shows the limit and no open, agreed or available figure: it cannot read the own types, and too much room would be wrong.
- The price of one unit is not offered as what a record is worth. A limit field that must be filled in is not offered either.
- "Only warn" is not offered: everybody could pass it.
- Agreed work counts before tax, an issued invoice with its tax. A credited line does not become agreed again.
- The built-in "credit hold" is another rule; own types do not read it.

## Database and shared files
Migration **0294 here, reserved as 0306** (the runner takes no gap): the closed list of the real sign-in with one row more, the table above, one function that begins a limit (it asks that the named release is the live one, and acts once) and two that read. **To read:** the two platform logins of 0086 may execute the first, the application's login the other two; no person gets a right. Closed for a signed-in owner (`kind=creditLimit`) in worker and database. Operation reader 221, provisional. New part `rule.creditLimit` in the pair list.

## Join notes
Copy the closed list again from the last text on `main`; 0294 becomes 0306. These clash with other rows: reader 221, shards 355 to 357, `company-rule-pins.json`, `part-pairs.json`, `staff-kind-fields.json`, the table count (344 here).

## Limits
- Several lines worked out again by one press are asked one after the other: if one rises and another falls, the press can be refused although the sum does not rise.
- An action that the customer decides through a link cannot lead into an agreed stage, whichever is set up first: the database makes that decision and asks no limit.
- The reason may stand there from an earlier time; the history shows when it was written.
- **The line in the customer's history is prepared, not yet on a page:** `main` has no history page of a record. `limitsEmptiedOf` gives the sentence and the time; the packet that brings the page (HISTORY-1) reads it at the join.
- A closed built-in order that is opened again counts and is not asked, as before this packet; the approver reads it.
- When two customers are joined, finished work that stands in a counted stage stays with the archived one and leaves the sum. A person can cancel it, move it to a stage that does not count, or lower the limit of the one that remains.
- More than 5,000 open agreed lines of one customer are not added up: the action stops and says so.

## Not verified
- Board, assistant and automation each on their own (one test of a press without figures stands for all three; they share one writer); a customer type that belongs to one legal company. Joining two customers with agreed work by running it; a let-through that also needs an approval; a real model; hosted CI.
- In this machine without Docker, seven older tests of the test lock and the container guard (`dependency-boundaries` 3, `test-lock-observability` 2, `repository-hygiene` 1, `release-activation` 1, which pauses a container) fail: `docker` is missing, or a file is meant to be unwritable and the lane runs as root. The three of the lock and hygiene files fail here on untouched `main` too. Hosted CI has to show all seven.

## Gates (own runs, 24 and 25 December)
- PostgreSQL, own files: `credit-limit` 6, `credit-limit-together` 11, `credit-limit-agreed` 8, `credit-limit-again` 10, `credit-limit-clicks` 5 (a real browser), all passed.
- PostgreSQL, older files, all passed: `customer-credit`, `payables`, `guard-move`, `parts-settled`, `kept-records`, `booking-edges-moves`, `x3-guarded-moves`, `staff-open-kinds`, `staff-open-sets`, `booking-set-customize`, `customize-release-switch`, `tenant-isolation`, `migrations`, `link-set-later`, `write-fence`, `staff-settle-failed-go-live`; `release-activation` but for the one above.
- Unit: the 189 files that touch the changed modules, 3,265 tests; three lists had to learn the new names and pass now, and the 69 files that touch the form ran again at the end (988 tests). Architecture: all files, but for the ones above.
- 49 controls with 136 expected reds in `test/evidence/CREDIT-LIMIT-2.expected-red.json`: each was broken in a separate copy, went red for its own reason and was restored. Three controls of the closed list (BATCH-266, BATCH-268) point at 0294 now, because it holds the live text.
- `check:app-release`, `check:demo-release`, `check:boundaries`, expected-red (6,858 entries), the schema picture, `regen-shared`, typecheck, eslint and prettier on the changed files: passed.

## Test it yourself
1. Customize: add to your order type an action "Confirm over the limit" beside "Confirm", and an optional text "Why".
2. Customize, "Rule on an action … stops at the credit limit": choose Confirm, the limit, the amount of the lines, tick the agreed stages, name the second action and the text. Read the review, approve, make it live.
3. Give a customer the limit 5,000.00. Confirm an order of 4,200.00: the review shows the figures. An order of 800.01 is refused with 0.01 over.
4. Write the reason on it and press "Confirm over the limit". Then raise the first order: refused.
