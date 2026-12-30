# COLLECT-SAYS-1: "Collect" names approved work it cannot bill (one lane, a fault on main, money)

You make the NEW branch packet/COLLECT-SAYS-1 from b8ffbb94cfd1352abfece2157ec231ccc3c72254 (main). Read first, all binding: AGENTS.md; from origin/claude/lane-briefs, folder lane-briefs: RULE-ZERO.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md.

## The fault
`packages/postgres-provider/src/docgen-collect.ts`, the candidates' query: `s.<earned> BETWEEN from AND to`, `s.<party> = customer`, `s.<currency> = currency`. A row whose day, customer or currency is EMPTY is dropped and nobody is told. Two hours approved for CAD 80.00 without a day: beside other work the invoice is drafted without them and no note stands; alone, "Nothing new to collect for this customer and period." The money is never billed. Proof to start from: docs/design-notes/behave/probes/flow-collect.proof.ts on origin/claude/list-flow-1 (it asserts the fault; yours asserts the cure).

## The cure
1. The same press also looks for rows of this company in a billable state that are not archived, NOT on a bill that stands already, and whose day, customer or currency is empty. It bills none of them. Each is said by name, in the notes and instead of "Nothing new to collect":
   - no day: `"Without its day" is approved and has no day, so it is on no bill. Fill in the day and collect again.` Use the name the company gave that field, not the word "day".
   - no currency, where the row has a currency field: the same way.
   - no customer: it may be anybody's, so ONE sentence for all of them with their number and at most three names, never one for each.
   An empty day or currency is named only for a row of THIS customer.
2. Limits: at most 50 looked up for each source, "and more" beyond; at most five names in full. The press may not get slower: measure it with 10,000 rows of which 20 have no day, before and after, and add no index unless the numbers ask for it (then a migration from 0440 on, provisional).
3. Rights: such a sentence is told only to who may read that record type and that record, by the way the press has already (`PressSentence.about`, `readable`); everyone else gets its plain form, without name or number.
4. The same question for every other way that makes a bill or a list of what can be billed from the same declaration: look for each reader of `billableStateIds` and of the earned day (collecting for many customers at once, ready to bill, what it comes to so far, the workflow or clock that collects). Where one drops such a row without a word, cure it by the SAME helper, not a second text. Say in the record which ones there are and what each does now.
5. A row of an EARLIER day than the period, approved and on no bill: change nothing. Say in the record, with one case, whether anybody is told today.

General: it is a rule of the block, for every record type a company makes itself. No record type, field or trade is named in the program.

## Tests and end
PostgreSQL: each of the three empty fields, alone and beside good work; already billed and its day emptied afterwards (not named); a second customer's row (not named); a person without the right. Figures by hand. A control for each part of the cure. Run: your files, the collect, docgen, ready-to-bill, billing and generate files, `own-pages-speed`, both type checks, the build with its declarations, eslint, prettier, preflight, check-expected-red. Not the whole suites.
Record docs/execution/packets/COLLECT-SAYS-1.md, at most 40 lines, `Status: BUILT`, `CI tier: pull request`. Explicit paths; each message ends with: Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>. Push only to your branch, never force, open no pull request, start no run on GitHub, use no advisor tool. Invented names only: the repository is public. A note FOR THE LANE on your branch is a real order.
Ends with a commit whose first line is: CODE FINAL COLLECT-SAYS-1
