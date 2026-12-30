# OUTSIDE-1-A8 — one component draws the pages for people outside

Status: BUILT (the closing checks are green; the read comes next)
CI tier: pull request
Branch `packet/OUTSIDE-1-A8` from `packet/BATCH-289` 5345c15e1d.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Outside page", "Show outside" and "Look", as Customize has them; no new block, page, engine or kind of change. The shared part knows kinds of parts and kinds of fields only.

## FOR THE OWNER
No new right, login, address, process or migration. No bill changes. Everything for people outside stays closed.

## Done
- **The shared part**, `apps/web/src/outside-parts.ts`: draws a page from words, look and language. No band, script, form or reader. A test walks its imports and compares them with a closed list. `outside-page.ts` keeps the band for staff and puts it around the page; "For staff only" stands beside the lines now and not in the page.
- **What is not known.** `outsideText` turns an answer into words; the preview builds the same kind of answer (`outsideAnswerOf` in `field-value-format.ts`). An unknown choice, stage or unit is left out with its label; in a table its cell stays empty. The band says "Not shown outside: this choice is not known", with the names.
- **Words** in one closed list for each language (`outside-words.ts`), English now. **The look** the company declared is that of the page and of the preview (`look-attributes.ts`, used by the pages of staff too). Pictures are named by their record, targets are 44 points, the keyboard reaches all.
- **Price rules changed after billing:** the refusal names no amount, day or number for who may not read the invoices or their lines.
- **BATCH-289.md:** the last line of the owner's list, and the line about the company's own pages.

## Ran and passed (sandbox, Node 22.22.2, PostgreSQL 16)
- **On the last program text:** `outside-preview` 31, `outside-customer-preview` 3, `outside-lines-preview` 3, `outside-door-clicks` 1 (a real browser: sizes, keyboard, colours); 59 unit files, 685 cases; the recorded pages, 179; both parts of the types; seven architecture files, 91 of 95.
- **Before the last move of one function** (`eaeec39ff7`, the web part and its tests alone): `outside-whole` 11, `outside-pictures` 17, `outside-parts` 8, `outside-lines` 16, `outside-customer` 36; the billing files that name the refusal, 10 files, 51 cases, whose program text has not changed since; 45 unit files, 558 cases; lint whole; new document names; `regen-shared --check`; `ci-checkout`, `preflight`, `test-reachability`, `expected-red-live-target`. Language coverage passed during that move.
- **Controls, both red for their own reason and back:** `a8-charged-before-without-the-right`, and `a8-unknown-choice-prints-its-id` before the move.

## Red
Four architecture cases, which stop at "docker ps failed" in this sandbox: three "matrix pre-lock guard / refuses to start" in `dependency-boundaries`, one "matrix lock and legacy-process waits" in `repository-hygiene`.

## Closing checks, run on the last text (30 December, at 25374bf674, Node 22.22.2)
- Green: lint whole; prettier of all changed files; new document names (115 files); `regen-shared --check`; `check-expected-red.sh` (8,851 texts in 736 lists).
- The control `a8-unknown-choice-prints-its-id`, run again where the function stands now: red for its own reason, then back with 21 passing.
- Language coverage by `preflight-language-coverage.ts`: green. `check:language-coverage` itself needs the receipts of all suites, so it runs on GitHub only.

## Not run on the last text
- The files under "Before the last move of one function" were not run again after `eaeec39ff7`.
- Left to GitHub by order: all else.

## Known, not changed
- A currency of three capital letters that this release does not list is shown, in the preview as by the reader in the database. To leave it out needs a migration.
- A stage cannot be chosen as a field of a view today; its case is proved by a unit test, not on the database.
- A record whose only shown field is an unknown choice is called "Without a name", and its card does not lead to its lines.
- A look with a screen reader by a person.

## Next
The read, then C1 of `OUTSIDE-1-SITE.md`.
