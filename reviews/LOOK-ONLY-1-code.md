Verdict: ACCEPT
8810a5e61bfbfee8228b2c1313e1a8696893a2c6

Read with git only, difference from b4d5630f7b. Nothing was run. No musts.

**Can such a person do anything? I found no way.** Asked in the code, right by right:
- Acts: the role holds reading rights only. A right that any act asks is never ticked, and the database gives the two new boxes one right each, asked by no act. A press for the company's page still needs the box for preparing the month; the new box opens the page alone.
- Sending, links for outsiders, statements: each asks a right of its own (send, issue, enroll) that no box of this role brings. Files: open and download only; adding, making a paper, taking off a file are refused, the last two in the database as well.
- Assistant: the signed-in chat is only for who may change the design, so this person has none. A plan made as them is refused by the right. Answering a workflow or an approval needs the right of that act, or being named as approver by the company.
- Giving rights: Customize asks the author's right. A role with these boxes is written only by the owner, or by somebody who holds all of it; it is approved and given as any role.
- Other companies: the bank list, the company page and the refusals are asked in the company where the role is held.

Design read: all three additions are in the code. RULE ZERO: held; the ready role is data and names engines, no type. Migration 0408: three functions, each its last text plus the lines the record names; no new function, login or table.

**Shoulds**
1. `#pressedNowhere`: a type that all companies share has no company, so `recordCompanies` gives none and the press counts as "nowhere". "Send by email" of a customer statement reads back the customer: somebody who may send it in ONE company and fails for another reason (the address is not shown to them, say) now hears "denied", and the history says denied. Cure: where the type has no company of its own, leave the refusal as it was; a test with a right held in one company.
2. The walk takes its acts from the stored list, but "Send by email" (three forms of it) is added when that list is read. Take them from `parsePinnedOperationCatalog`, so that sending is in the walk too.
3. The walk posts to every address but looks only at what the answer tells. "Nothing has changed" compares the modules, the books and the bank. Compare also files, links, emails, approvals, roles and saved filters, or say in the record that it does not.
4. "Reads every list of the books" is not so for the page of tax rates and registrations: its right to read comes only with setting up accounts. Name it under Limits (the tax report itself goes by "Read posted books").

**At the join**
- `staff_choice_grants` and `staff_part_waits` are also written whole by BATCH-291 and LOT-TRACE-1; `bank_source_not_matched` by BANK-LINES-1, BANK-MATCH-1 and CURRENCY-1. The last one must hold everybody's lines, and the older controls that now point at 0408 follow it.
- 0408 is taken by several branches; rung 290 and the suite numbers are provisional. New addresses and acts of the other branches come into the walk by themselves: run it on the joined tree.

**For the owner's yes** (two rights, not one; the record says so)
- Reads the bank lists and matches nothing. Opens the page of its own company. Off for everybody, the owner too, until ticked; each waits for its own yes.
- What this person sees that was not said aloud: customers and suppliers of ALL own companies whole, with phone, address and credit limit; every file on a record they may open; people a paper names, with every ordinary field on them (a private email or a wage, if the company wrote it there). The form names those types apart, to untick. Pay rates of the time clock and standard cost stay out.
- They can take a list and the tax report away as a spreadsheet, and look at or print a paper; nothing is stored by it. The spreadsheet of a report asks a right of its own, which this role has not.
