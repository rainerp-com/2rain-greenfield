# REAL-FAULTS-1: three things that did not work, and one that was not proven

Status: BUILT, to be read.
CI tier: pull request
Branch `packet/REAL-FAULTS-1` from `packet/BATCH-303` 3b4aee79b9. Critical: approvals and money (point 1). No migration, no reader rung, no new right, nothing opened.

**RULE ZERO.** No block is new and no type is named. Each cure stands in the engine that all types share; the tests use types made up in the test.

1. **An approved step that books in another currency could not be pressed.** Whoever asks sends the record; the press also sends what its page said the entry is worth at home (CURRENCY-1). That stood in the digest of what was approved, so the two never matched and the page said “needs an approval” for ever. It stays out of the digest now, as the words a person ticks do (OUTSIDE-1-A4). The press goes on judging it by itself: a rate that changed since the page was read still refuses, and an approval says nothing about the rate. `move-approval.ts`; test in `currency-said`.
2. **A parts list could come to contain itself by a line that is moved into it** (“Move chosen lines”). The check looked at the list the line stood on, and only at links the edit itself sent. It takes the list the line goes to and what the line names now, by its list or by its item. The page shows the refusal at the yes. The other half of the note, a link that starts by itself, cannot happen: Customize refuses such a rule on every link this check goes by; the test holds that. `structure-guard.ts`; test `structure-followed`.
3. **A choice that is fixed once could not go live, nor a check at the save that reads a fixed box.** The trial of a new design edits made-up records, and edited what no edit may write. Now a fixed choice is tried when a record is made, and the example of an edit leaves the fixed boxes as they were: it starts from a record that differs in the other boxes. A check about fixed boxes alone is tried on new records only. Where no edit can break a check, for what is fixed holds it, that example is not asked for; both examples of a new record always are. `formula-validation-plan.ts`, `formula-validation-witness.ts`, `release-verification-service.ts`; tests `fixed-once-live` (seven kinds of box in one change) and `fixed-once-examples`.
4. **That a right a change loses is still refused** while the shipped list of rights names it, is tested now (`lost-right-refused`), from the third read of BATCH-301. No program changed.

A design without a fixed box compiles to the same bytes: the examples change only where a check reads one.

## Checked
Red before the cure: 1, 2, 3 on PostgreSQL. Six controls in `test/evidence/REAL-FAULTS-1.expected-red.json`, each run red for its reason. CHECKS

## Test it yourself
In the demo as owner, a type with a choice: in Customize make the choice “fixed once”, publish, and put a check on it. Before, publishing stopped with “operation input contains a field outside its writable set”.
