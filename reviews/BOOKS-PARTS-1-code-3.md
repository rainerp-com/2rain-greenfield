Verdict: ACCEPT
6d55fb11a66a059b4b1d647e24c6c7381b6423d3

Code read of slice 3, ab3b3c09ef..6d55fb11a6. I also read the program code of slice 2 (366498f979) whole, because so far it had only been read where slice 1 touches it. Git only, nothing was run. No must.

## What you asked
- **A company of before keeps every button: yes.** Both ways to a new version (at the start of the program, and on top of the company's own changes) are refused while a Task of a page would go without a button in its place. The question is put to the two designs; no part or page is known by name. The only change let through meanwhile is one that adds exactly the parts that wait, on exactly their page.
- **And back: yes, by reading; no test does it.** Going back leads to the version before, which still has its Tasks, with or without the kept buttons. From there the same question is asked again.
- **The clock for a part nobody placed:** a journal with a day to be reversed on is still reversed on it, by the worker, also when Books is taken off. Tested. The person reads how many and the sums before the yes, if they may see journals. A repeating journal keeps its list. Bank, assets, spreading and own companies have nothing on the clock.
- **"Books for a small shop": nothing special.** Two steps, Books and Bank, on the company's page, through the same functions as "Add a part". It holds IDs as data; no engine knows the set. Today does not invite anybody to it: the invitation takes only the first set of the list.
- **No right by placing: holds.** No new right, login, function, table or migration. Each press asks the person's own right as before.
- **Slice 2, the code:** each of the 24 old Tasks has its act in the button block, and the company's page has only its facts.

## Before the first company with the real sign-in gets this version
**1. A company of before with the real sign-in stands still, and nobody tells it why.** This harms nobody today (no such customer yet), so it is no must here, but it must not be lost.
- Its new version is refused, as wanted. But its Customize page never shows "Keep these buttons": that button stands inside the refusal, and `staff-customize.ts` hands the page `upgradeRefusal: null`. The refusal is recorded without the mark `staging`, so the owner's list of refusals leaves it out too.
- The installer cannot open the way either: `declareEnginePart` is on the list "after its own review", which `staff open-kinds` does not take. With several parts it is a set, and sets are not taken there.
- Meanwhile every other change of its own is refused, with "approve and activate the pending platform upgrade", which does not exist.
*Cure, with the review that opens the kind:* show the refusal and its button to the owner there, admit the set that only keeps acts, and test it with a signed-in owner. *Now:* put it in the record. "Customize shows Keep these buttons" is true only without the real sign-in.

## Shoulds
1. **The older company's test is thin.** `books-parts-older` looks at 7 of the 24 acts and at the journal list. Take all of `BOOKS_ACTS` and the four statements, and go back once after the upgrade: every button is there again.
2. **What is due is counted from a private list.** `part-clock-due.ts` knows one source. A later part that names another in `clock.due` would say nothing, without an error, although the record says "Nothing else is changed for a new part". Let a test fail when a named source has no reader, or let the source bring its own count.
3. **Between "Keep" and the upgrade each act stands twice on the page.** Harmless; say it in the form.
4. **Record:** `@@GATES@@` is still empty, and "Slices 2 and 3 have not been read by anybody" is no longer so.

## What of slice 2 is still missing
Its program code is there: the 24 acts, the page without Tasks, the shipped design that starts without the books. Missing:
- **the tests that change with it.** Many click tests go over the company's page. The record gives no result for any (Gates is empty), and your note a1cd94a68e names eleven red ones to sort out;
- **the time of the company's page before and after,** promised in the design, not in the record;
- **lists of a part:** the form is there, but no part of the books uses it. Lists for assets, months and own companies are left to later lanes by the record. That is allowed, but the brief asked for "buttons, lists and tasks", so say it to the owner.

## Can BOOKS-START-1 begin here?
**Yes, its slice 1** (the set that asks, is kept, acts and is taken back, on a made-up set). What it stands on is here: parts, the form `enginePart` in a set, `buttonNamed`, `whereButton`. Three conditions:
- the three musts of its design read are in its text first (I have not read its newer commits);
- it starts from this head or later, not from df6d767efb;
- the rest of slice 2 is tests and record. If it still touches `books-acts.ts` or `starter-parts.ts`, that goes in first.
Its slice 2 goes on waiting for BOOKS-EASE-1 and FIRST-STOCK-1.

## For the owner's list
- Nothing new in rights, logins, functions, tables or migrations.
- The new kind of change "add a part" stays closed in the real sign-in. Until it is opened, a new company there cannot add the books by itself, and a company of before gets no new version and can change nothing in Customize.
