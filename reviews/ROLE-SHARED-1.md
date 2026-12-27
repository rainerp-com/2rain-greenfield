Verdict: ACCEPT
a0108d25b10bd78a5ab06b24bd85a77794165c16

This is a read of the DESIGN (there is no code yet); the coordinator's note above it (88a077c01) is right and binds too. The design keeps to points (2) and (3) of the owner's yes: two ticks, off, nothing for items or places, no completing, no closing, closed in the real sign-in as `rolePartiesAdd` and `roleMonthPrepare`. The wall is the right one: still DENY, plus a word that only named doors understand. Build on. The points below bind the code; the code review will look for each. Read only; nothing was run.

## The wall
1. **"Only the operation gateway honours it" does not by itself keep out an import or a linked step: both go THROUGH that gateway.** The import presses with channel `IMPORT` (`record-import-rehearsal.ts` 213, `semantic-operation-gateway.ts` 7174), the assistant with `AGENT`, and a follower or linked step is pressed again inside with the SAME channel and company as the person's press (`deed` in `#followDoors`). Cure: `rolePress` counts only when the channel is `UI`, the actor is a person who is the principal, and it is the outermost press, not a deed, an opened record, or one of `invokeTogether`. One test for each of the five.
2. **The company comes from the invocation, never from the posted body.** `extractLegalEntityScope` picks up any key called `legalEntityId` anywhere in the input. For these doors read `invocation.recordCompanyId`, check it against the live role, and put it into the digest of the yes: today only an approval and a set of links do that (`recordCompanyId` at 7156). Else the yes given for company A could be spent for B.
3. **Database, same transaction.** `role_press_held(tick, company)` also refuses an AI employee and a robot, takes the policy epoch as the ledger does, and asks a live grant, live role and live membership IN that company. A role held in every company passes as today, by its ordinary right.

## Tick A, `addParties`
4. **Adding an address or a role to a customer that already exists is a correction.** The design lists "an address" and "Customer or Supplier" under what is added, and asks "does another company use it" only for corrections. Scene: company B delivers to "Ruben Oak"; Priya of company A adds a second address, and it stands on B's pick list. Cure: only the first press that makes the customer adds freely; every later address or role takes the check of a correction.
5. **"No other company uses it" needs a lock and the whole list.** Scene: Priya corrects the name while company B saves its first order for him; both commit. Built-in documents keep the id as text, so the row lock alone is not enough. Cure: take `lockForMerge` on the customer (and on the address, which is named by its own id) AND the row lock, then read. Take the columns from `namingColumns` and the closed list `merge-points-at`, with the platform's own tables (statements, emails, links, rate tables), finished and archived records included. Unknown counts as used. Say also what holds for one that the owner or a file added and nobody uses yet: refuse it, unless this company's own press added it or only this company's records name it.
6. **The email address.** `documentEmails.addressFieldId` may be any text field of the customer, so also the contact text. Cure: when a design uses a field of this tick as the email address, a role may fill it when it adds the customer and may not correct it afterwards; the form says so. Otherwise a person with this tick and ROLE-SEND-1's changes the address and sends there.
7. **Fields are refused at the door, not only left off the form.** A posted credit limit, hold, currency, terms, tax, salesperson, default address, own field, own link, or the kind Worker is refused by the gateway from one closed list, on the add and on the correction, before anything is written.
8. **The answer of the press.** The gateway reads the saved record back whole, and `readBackWithoutGuardedFields` takes out only costs and fields hidden from the role, not the company's own fields. Cure: the answer, the history line and the confirmation carry only `sharedRecordFieldIds`.
9. **What the refusal tells.** "Another company uses it", without which or how many: accepted, the brief wants it said. The same words for every reason under point 5, so that nobody can tell an order from a statement.

## Tick B, `prepareMonth`
10. **Do not widen the shared checks.** `bank_apply_head` is also the head of complete, reopen, discard, deposit and posting a fee, and all of the reconciliation asks ONE right, `bank_reconcile`. `bank_may_read` also opens the deposit candidates and the completion review. Cure: the tick is honoured only for the capabilities `bank_statement` and `bank_match`, and for reading only in `bank_match_review` (and `bank_reconciliation_review` if the page needs it). `ledger_boundary_access`, which the run uses, also guards close, reopen and the taking back of a run: leave it as it is and give the run a branch of its own that keeps its epoch lock, its company lock and its revision. Name this in the record.
11. **A mixed run is judged by every ROW of the plan, under the locks,** through the schedule's role (`ledger_recognition_is_cost`), not by whether a cost stands in it (`ruleId` in 0326 asks only that). `ends` is refused. The refusal comes before anything is written.
12. **The review shows revenue today.** `ledger_recognition_review` returns the legs of the plan and of the LATEST run, revenue included. For the tick: a plan with revenue in it returns the sentence and no figure, the latest run only if it was costs alone, and `ends` nothing. Test it at the function, not on the page.
13. **Whose match it is** does not stand on the match; it stands in `bank_reconciliation_events` with the invocation. Ask every line of `unmatch` before the first one is changed, and a line with a live `bank_line_posts` is refused even for one's own. A mixed press is refused whole.
14. **The tick's words** say what the person will then see: the lines and balances of the bank statement and the entries of the bank account of this company. Statement refusals name the last closing balance.

## The question
Rightly put, and rightly refused meanwhile. Depreciation is rightly left out: it is a run of its own.

## Tests owed
- Priya adds "Ruben Oak", books 120.00, marks ten lines; Nora completes; in the other company each is refused, also when the posted body names it.
- The direct post to the import by a holder of only this tick, no import page, no taking back of an import (the coordinator's note).
- Two connections: a correction in A beside B's first order: exactly one of the two answers is possible in each order.
- Complete, reopen, discard, a fee, a deposit, close, a journal, an account, straight at the database by a holder of only `prepareMonth`: each refused.
- Taken off between the page and the press: refused; somebody else's match, in the same press as one's own: nothing changes.

## Join notes
- No other open branch states the bank or the recognition functions again. `staff_choice_grants` and `staff_part_waits`: one last text with ROLE-PDF-1, ROLE-SEND-1 and ONE-SHOP-ROLE-1.
- SOLE-GIVER-1: "Correct job time" with either tick stays refused for oneself.

## Filed
- `northstar.ledger` rights stay unchanged; say in the record that neither tick grants `bank_reconcile` or `recognition_run`, so nobody "simplifies" it later.
