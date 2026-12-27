# ROLE-SHARED-1 — A company ticks that a role may add customers and suppliers, and may book the month's due costs and prepare the bank

Status: BUILDING
CI tier: pending full
Branch `packet/ROLE-SHARED-1` from `packet/BATCH-277` 4b057c004. Critical: permissions, company separation, money. One migration (0353, provisional). The owner's yes of 26 December 2026, points (2) and (3), nothing beyond. Trades: a hire desk that takes a new customer, a workshop office that books its insurance and prepares the bank.

## Question for the owner (nothing waits for it)
1. The month's run is ONE entry for spread costs and for revenue recognized over time. The yes names costs. When revenue is due in the same run, the role is refused in words and the owner books it. May the role book such a mixed entry too?

## What exists and is reused
Ticks of ROLE-CHOICES-1 (`choices`, `staff_choice_grants`, the form, the approver's text, the wait in the sign-in); "still DENY, plus a word that one gateway knows" (`sharedRecord`); `recordCompanyId` of an invocation; the review and the run of PREPAID-SPREAD-1; statement, match and match review of BANK-RECONCILIATION-1; the name search and the columns that can name a record of MERGE-RECORDS-1.

## The wall
- A press that names no company stays DENIED for a role of one company. That is the default, and no ordinary right gets through it.
- New: a closed list of doors in one file, each an operation with its tick. For such a door the policy still says DENY and adds `rolePress`, only when the press NAMES a company and one live role holds the tick in THAT company. Never "a company the person has". Only the operation gateway honours it, at these doors; an import, a workflow, an automation, an AI employee and a linked step do not.
- The company is on the page before the yes: written out where the role has one, chosen by the person where there are several, never preselected then. It is stored with the press.
- The database asks again in the writing transaction: `role_press_held(tick, company)`, live grant, live role, live membership in that company, live company. Taken off: the next press is refused, also on an open page.

## Tick A, `addParties`: "May add customers and suppliers"
- Needs "Sees customers and suppliers" on the same role; without it the box gives nothing and says so. The form has only fields that tick shows.
- Adds: number, name, contact text (phone and contact person stand there), an address, the role Customer or Supplier. Never Worker or Salesperson: a worker can be linked to a sign-in.
- Corrects: name, contact text and address, only of one that no OTHER company uses. Used means: a record of another company names it by a link or by its stored id, or another company's press added it. Never: credit limit, hold, currency, terms, tax, own fields of the company, archive, merge.
- **What a change to a shared customer means for the other company:** all companies read one record, so a new name would stand on the other company's lists and its next papers at once, without its yes. So the role is refused there and told that another company uses it, not which. The owner still can. Papers already made keep their words.
- The same name (capitals, spaces and punctuation aside) is said before the yes, with the ones the role may see; adding another is a second press.

## Tick B, `prepareMonth`: "May book the month's due costs and prepare the bank"
- Company page of the role's own company: name, code and status, and three Tasks: book the months that are due, start from a statement, match (with the proposals) and take back a match.
- Refused in the database: ending a cost early, a run with revenue in it, taking back a run, a match somebody else made, a match of a posted fee (that reverses an entry), posting a fee, complete, reopen, discard, close, reopen a month, an account, a journal. Those Tasks are not on the page. Depreciation is a run of its own, so it is not in this tick; the tick says so.

## Doors and functions that change
- **SQL again from the last text:** `staff_choice_grants` (0301), `staff_part_waits` (0352), `bank_apply_head`, `bank_may_read` (0199), `bank_apply_match`, `bank_match_review` (0204), `ledger_apply_recognition_run`, `ledger_recognition_review` (0326). **New:** `role_press_held`, `role_press_companies`, the check of a party press.
- **Code:** `role-choices.ts`, `current-policy.ts`, `semantic-operation-gateway.ts`, `semantic-query-gateway.ts` (the company's own page), `module-runtime-interpreter.ts` (the party press), the contact and company pages, the role form and its words, `staff-review-kinds.ts`. `workflow-gateway.ts` stays as it is, with a test.
- The role form names every OTHER ticked right that does nothing for a role of one company.
- Closed in the real sign-in under two names: `rolePartiesAdd`, `roleMonthPrepare`.

## Where the neighbours meet this
`staff_choice_grants` and `staff_part_waits` are stated again by ONE-SHOP-ROLE-1, ROLE-PDF-1 and ROLE-SEND-1 too: one last text with every tick and every row. Migration 0353 and the reader number are claimed by them as well.
