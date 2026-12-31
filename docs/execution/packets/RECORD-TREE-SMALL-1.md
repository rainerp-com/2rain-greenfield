# RECORD-TREE-SMALL-1: what the accepted reads of the trees of records left

Status: CODE FINAL, read ACCEPT at e55ed56421 (after it only this record)
CI tier: pull request
Branch `packet/RECORD-TREE-SMALL-1` from `packet/RECORD-TREE-5` e01c9e2b94. Critical: rights (`engine-rests.ts`). No migration, function, login, right, role, tick or clock.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** No new block: the figure of the shared catalogue and the part of a record's page do what they said, for every type.

## What changed
1. **Own records of a type all companies share** (`restsAsker`). The list of such a type asks the rule "own records only" for no company. A figure or a source over it asked for the company at work: somebody kept to their own in all companies, who also has a role that sees them all in one company, was told a larger figure than that list shows. Both ask alike now, and nobody is told more than that list tells them. Whoever opens such a type here by a tick alone, and has the plain right to it in another company, is no longer kept to their own here.
2. **The figures on a record's page** (`page-part-answers.ts`):
   - on the page of one of our own companies they are of that company, as the rows of an engine there are;
   - where a person can open no company, the page says so and no longer asks to choose one;
   - "In Company A" stands with its figures, and not alone where none of them is in the design any more (`whose` of a row).
3. **A test** for books that cannot answer: that one figure is "not read", the one beside it stands.

## Not changed, said here
- A hidden FIELD of a type all companies share is still asked for the company at work (older than this; on the board, `open-record-tree-rows-small`).
- All companies on the page of a shared record share the 5 seconds of a read; with very much under it the last ones say "Could not be read just now".
- More than ten companies: the page says how many there are, and nothing leads to the others.

## Gates (Node 22.22.2, PostgreSQL 16)
- PostgreSQL, 0 failed: `record-under-companies` (6), `record-under-costs` (8); neighbours `record-tree-lists`, `record-tree-rows`, `source-own-records`, `role-reads`, `record-parts-rows`. Unit: `record-parts`, `totals-line`, `source-report-rights`, `record-under`.
- Control red for the reason it names, and restored: `under-shared-own-by-one-company` in `RECORD-TREE-5.expected-red.json`.
- Both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`.
- NOT VERIFIED: the page of one of our own companies with a figure on it, and a figure that is gone beside one that stands (by reading alone).

## Test it yourself
1. With the tree of `RECORD-TREE-5.md`, add a shared type Yard, a link "In yard" from Cabin to Yard, and put "Nook: Room, with everything under it" on the page of a yard.
2. Open the yard with two companies: a row for each, and each says whose it is.
