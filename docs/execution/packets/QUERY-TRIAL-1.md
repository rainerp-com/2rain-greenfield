# QUERY-TRIAL-1: a query is tried with what its own draft reads

Status: CODE FINAL
CI tier: pull request
Branch `packet/QUERY-TRIAL-1` on `packet/QUERY-FIGURES-1` (accepted), which it holds. No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO. Which blocks make this?** A company's own query, which it writes in Customize. No engine, type or trade is named; proven on a made-up engine of kilns.

## In plain words
Before a company says yes to a query of its own, it can press "Try it", and whoever approves sees its first rows. That trial looked only for what the running version already uses. A query on clocked hours ended in an error there, and one over open documents or due reminders said "no rows" although there were some, so somebody could turn down a good query or approve one on a false picture. Now the trial reads what the draft reads.

## How
- `companyQueriesOf` remembers which reads came from a draft (`planned`) and reads those, and only those, through a view that also holds what the draft reads. It is worked out by `enginesInUse` over the running design with the draft in it: one function, no second list.
- `viewWithEngines` (`request-runtime-view.ts`) gives that view: the same request, person, company rights, release and policy version; only `engines` differs. It is not kept with the release, and the page's own view does not change. Rights are asked for each read as before, by the same questions.
- The questions of one page still share one time limit and one place.

## Control (`test/evidence/QUERY-TRIAL-1.expected-red.json`, 1), run red and restored here
`qt1-draft-read-with-the-live-view`.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- PostgreSQL: `company-query` 11 (one new: a draft over rows and a figure that nothing live uses gives both; a person without the right to its cost is refused; a live query on the same page answers; nothing of the draft stays), `company-query-own`, `company-query-clicks`, `workflow-company-query`: none failed.
- The made-up engine now finds what it is asked in the view, as the engines of the platform do, so the older cases prove QUERY-FIGURES-1 on PostgreSQL too.
- Unit: `company-query-design`, `company-query` 27; architecture: `request-runtime-view-boundary`, `logic-block-authority`, `refusal-words`, `general-blocks`; none failed. Both type checks, eslint, prettier, `regen-shared`: clean. Not run: the whole suites.

## Not covered

A trial over open documents or due reminders is proven by reading only: the made-up engine looks among `engines.sources`, those two in lists of their own, which the same function fills.
A trial works out the engines of the whole design once for each draft that is read; it was not measured on a very large design.

**After the read** (ACCEPT at 98a56db564, no must): `request-runtime-view-boundary` holds that nobody else issues such a view, and the sentence above. No line of the program.
