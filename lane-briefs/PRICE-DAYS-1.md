YOUR ID: PRICE-DAYS-1. A started day counts as a day in a share of a week, and a monthly price goes by the calendar
Read first, binding: `lane-briefs/OWNER-RULES-1225.md`, then AGENTS.md. Base commit: 2d55460efb8711cd79faec5167d9df578d25989a (batch 274, joined). Branch `packet/PRICE-DAYS-1`. No PR, never main, never force. Commit and push often.

THE OWNER DECIDED THIS on 25 December, for both open price examples (HIRE S10 and S11 in docs/execution/packets/PROOF-2-list.md). It replaces the reasoning of HIRE-RIGHT-1 that kept 425.00.
1. **A share of a longer price goes by started days, never by running time.** Week 350.00, 28 days 980.00, no day price: 3 days 350.00 (the smallest charge), 9 days 450.00 (a week and two sevenths), 8 days and 12 hours count as 9 days: 450.00 (today 425.00), 30 days 1,080.00. A day is a started 24 hours from the hand-over by the local clock, as whole started days are counted today; a day of 23 or 25 hours when the clocks change is one day.
2. **A price for each month goes by the days of the calendar month.** 930.00 a month, out from 11 June 00:00 to 1 August 00:00: June 20 of 30 days = 620.00, July = 930.00 (today 940.00), together 1,550.00. A month that is whole costs exactly the price, whichever month. February 28 or 29 days, a hire within one month (5 to 14 July: 10/31 = 300.00), and a hire over New Year too.

WHAT TO FIND OUT FIRST (first commit, at most 40 lines in the packet record)
Where each is worked out: `packages/domain/src/billing/cover.ts` (advance, the `partial` rules), `calendar.ts`, `quote.ts`, `running-total.ts`, `canonical-model/src/billing.ts` (`partial`, `partialTime`, `pricingWindow`), what Customize's form writes, and what the page, the preview, the drafter's text, the approver and the assistant say. Which stored rules exist in tests and starter designs.

HOW
- **One way, not one more choice.** We have no customers yet and the owner wants fewer switches: a rule with a share of a price made in Customize counts started days, and a rule with a month price and no shorter price goes by the calendar month. Do not add a tick for the old way. A rule ALREADY approved and billed must replay with the bytes and amounts it was billed with: a bill never changes and never gets a difference because the program changed. So write the new meaning as a declared value on new rules and new versions of a rule; the old value stays readable, is no longer offered, and the form says in one sentence what a new version changes.
- With SEVERAL prices (day, week, month) nothing changes: the cheapest combination, counted from the hand-over, stays. Say plainly in the record what "month" means there, and that the calendar month is for a month price on its own. If a month price stands beside a week price, no calendar cut may make it dearer than today: do not touch it.
- Where the rule bills every 28 days or "as soon as the 28-day price is reached" the share goes on working or the combination is refused in words as today; never a silent other amount.
- Money: exact until the end, rounded once per line, half away from zero. The sum of the bills of a hire equals the price of the whole hire, whatever the billing rhythm (once at the end, each month, each 28 days, a return corrected later, a unit exchanged in between, billed ahead with unused time given back). Income by day adds up to the bill; for a calendar month each day of July carries 930.00 / 31.
- The words on the bill, the page and the preview: "June 11 to 30: 20 of 30 days of 930.00 = 620.00".
- General: hire, storage, a service contract, a rented tool. No trade in the code. No new right, account or setting outside the price rule.

PROOF
- PostgreSQL tests through the real Generate, Issue and credit: the rows above; monthly and at-the-end bills of the same hire give the same total; a stop corrected from 14 to 12 July; two units with their own days; an old rule replays to the cent and by bytes.
- The rows S10 and S11 of PROOF-2 turned green in the list and the tests, one sentence each saying the owner decided it on 25 December 2026.
- Browser: the rule made by clicking, the preview says both amounts.
- Controls (money): the started day, the calendar share, the old rule's replay, "nothing twice and nothing left out" over a change of rhythm.
- RHYTHM-CUSTOMER-1 and CREDIT-FREES-1 change the same Generate at the same time: keep your change inside the price engine and the rule's form; touch billing-generate.ts only where you must and say where.

This is money: one design read, then one code review. Push the design note and go on building; I start the read when I see it. Migration numbers are provisional (0328 if you need one). Report "code final" in the last commit's subject. Packet record at most 80 lines, plain words.

## SECOND SESSION (26 Dec, 02:00 UTC): gates and the review's points
Code review ACCEPT at 57ba35287: `git show origin/claude/review-PRICE-DAYS-1:lane-reviews/PRICE-DAYS-1.md` (find the path with `git ls-tree -r --name-only origin/claude/review-PRICE-DAYS-1 | grep PRICE-DAYS`). Do NOT rework what is accepted. In this order:
1. Filed 1: a month voided and billed again names its own days (January, February, March billed; February voided; the line says February). Leave months out of the words only when live lines cover those very days; otherwise tell all and "… is billed already". One unit test, seen red first.
2. Filed 2: "of" only for a price that was charged by its share; a long price charged whole is told as a whole one. One unit test, seen red first.
3. Filed 3, orchestrator's ruling: a share of an HOUR alone stays possible as before (2.5 hours at 40.00 = 100.00 where the design says so). The owner's answer was about a share of a longer price; no choice is taken away beyond it. `newPlanShareProblem` lets it pass; one unit test. A part of a DAY alone: by started days, as written.
4. Filed 5, 9, 10, 11: only the sentence of `pd1-share-by-time-used`, the comment's function name, and `pricing-opening.test.ts` with the new window. Filed 4 and 6: one sentence each in the record.
5. Then the gates: types, lint, regen-shared --check, unit, compiler, integration, architecture, `test:agent`, web `test:contracts`; on PostgreSQL the files the review names under "Runs wanted"; the six new and four repaired controls.
Record: line 3 Status "code final", "Gates" filled in. Push after every point. Then stop.
