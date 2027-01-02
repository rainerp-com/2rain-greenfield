# APP-QUALITY-1: every app set up in Rain is easy to use

CI tier: pull request
Status: WORK IN PROGRESS — recovered 2 January 2027. Not ready to merge.

Which blocks make this? None new. Page defaults read from the compiled pages,
and ordinary changes of Customize (saved views, cards on Today, the menu,
the order of columns, numbering) that a setup makes last.

## What it does

- Letters are 13 px or larger on the ordinary screens; steps run in a dialog over the record.
- A list of a company's own type offers stage chips with counts and seven columns at
  first; a form shows six boxes where all its required answers fit.
- A record that was just made opens on its own page. A press that made a bill
  offers the way to it. A booking's next step stands on its record.
- `suggestedWorklists` and `suggestedMenu` work out what waits and where links
  stand from what the engines do, never from a name.
- `appQualityFindings` holds a design to one list of limits. The assistant is
  told them, and mends its own draft once before a person sees it.

## Recovered corrections

- An initial form may start a paper's date only from the selected company's
  authorised business calendar read. An edit or refused form does not get a date.
  The preferred currency is offered only on an unfilled required initial box,
  for the same principal, tenant, environment and company.
- Column order is an ordinary suggested Customize change, not a renderer's
  guess about whether a monotonically keyed order was edited. Preserve the saved
  order and view IDs. Only successful offers alter the draft used by the next;
  a second pass over the same worklists emits no duplicate arrangement or view.
- The day robot chooses a future rental start, reads the clock again after it
  opens the Hold task, and explicitly keeps the end of the quote. A later
  screenshot must not make its hold date stale.

## Proof so far

`test/postgres/app-quality-day.test.ts` does six jobs in a made-up trailer shop
and measures and draws each page. Prior baseline: 85 clicks, 30 boxes typed.
After: **not measured to the end**; the prior run stopped in jobs 3, 4 and 5.
The recovered robot has not yet run.

Local focused tests in `test/unit/menu-suggestion.test.ts` passed separately:
made-up type quality warnings, paper worklist replay/idempotence, preservation
of chosen column order, and initial scoped currency (4 tests, 4 pass).
`node scripts/regen-shared.mjs --check` passed after moving the 600s day into
its own provisional shard 916. The artifact-count gate needs Batch 315's
repacking at the join; do not queue or relax it.

## Open gates

- Both TypeScript projects, especially types-postgres, booked-record-draft,
  date-time-field and the newly added integration company-date regression.
  The first type check ran out of Node's default heap; the larger-heap run
  waited for the shared lock and was withdrawn, not passed.
- Run all six browser jobs against a real local PostgreSQL fixture; collect
  real page counts and renders; compare to the approved mockup
  `docs/design-notes/visual/mockup.html` and visual design note.
- Goldens, architecture checks, independent fresh read and hosted CI on the joined
  commit. No claim of approval or green full run.
- The quality findings as hints of the setup check (`config-told.ts`) after
  its other lane joins. The worklist suggestions have been proved as ordinary
  changes in the fixture; the real new-company setup path still needs a read
  and integration rather than a private runtime screen.

## Test it yourself

With a real local PostgreSQL fixture and the installed pinned Playwright browser:
`node --import tsx --import ./test/helpers/use-books-design.ts --test test/postgres/app-quality-day.test.ts`.
All six must finish before an after total; the APPQ lines contain the page evidence.
