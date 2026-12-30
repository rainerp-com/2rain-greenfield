Verdict: REVISE
ab3b3c09efe4c8ff58a698a8eb27fabde315331a

Difference read, 6c4751137b..ab3b3c09ef, against my four musts. Read with git only; nothing was run. All four are cured in code. One new must came in with the cure: one line of style. The parts of slice 2 that lie in this range were read only where slice 1 touches them.

## Must

**1. Every ordinary form in the program loses the shape of its fields.**
`apps/web/src/ledger-styles.ts`, line 481 (commit 119cca4e2d). The new rule for the form of a button was put into the MIDDLE of an older list of selectors. So `.form-fields input`, `.form-fields select`, `.list-controls input`, `.list-controls select` and `.list-page-jump input` now carry the rule meant for `form[data-step-ask]` (grid, at most 720 px, 12 px space above). They no longer carry their own (full width, height, padding, the page's font and size). That is every record form, every search and every filter of a list, on all pages of all companies. Fields come out narrow, low and in the browser's own font. It still stands at the tip of the branch.
*Cure:* give the old rule its whole list of selectors back, and write `form[data-step-ask]{display:grid;gap:12px;max-width:720px;margin-top:12px}` as a rule of its own. *Check:* the difference of that rule against 6c4751137b is empty; one picture of a record form and of a list with its filter, before and after.

## My four musts
1. **List of the bank: cured.** A page over a source is never closed by its query's type, and the acts its source rests on stay. Tested with the real bank source, in the unit test and with a row on PostgreSQL; a control bites on it.
2. **An act closes only its own: cured.** What stands is kept first; an act that is not placed closes only a registered capability that no page beside the parts uses. Queries are closed by pages and statements alone, so the trial balance stands without `ledgerFile`. Test and control on an ordinary edit.
3. **A stored release opens: cured.** Reading takes what is retired from the release itself. Only the first store asks the parts of that day. The test stores a release, registers a part that takes in one of its pages, and opens it; a new one is refused. The rule for the upgrade stands in the record and in `engine-parts.ts`.
4. **What went silent: cured.** Moving money and the tax report no longer ask whether a statement is placed. The Sales tax page stays and names the missing button. Journals that repeat keep their list. Reports, workflows, own pages and the tax page are named before the yes. On PostgreSQL the button books, and the tax report and the Sales tax page are offered.

**My shoulds:** done. Bank off and on finds its open statement and closes it; a crafted press meanwhile is refused; the role's tick; each act by itself; what stays is said; the reader number; the role form.

**Rights:** nothing got wider. A button now asks for the person's own right without naming a company. The policy then allows only who holds it for all companies; a role of one company gets in by its tick alone. The press is decided anew with the company named.

## Shoulds
1. `unplacedThings` looks for a type's name in ALL reports and workflows, also those taken off (`working`; `named` does the same for reports). A report that was retired long ago then keeps the journals' reads and acts open, and the sentence before the yes does not name it, because `restsOnPage` looks only at active ones. Use the active ones in both.
2. At the first store, also refuse a release that retired something the parts of that day do NOT close. Reading now takes every retired thing as "not placed", so for a new company nobody would notice a page or an act that a fault in the compiler took away.

## For the owner's list
No new right, login, function, table or migration in this difference.
