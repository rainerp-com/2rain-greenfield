# APP-QUALITY-1: every app set up in Rain is easy to use

CI tier: pull request
Status: WORK IN PROGRESS — recovered 2 January 2027. Not ready to merge.

Which blocks make this? None new. Page defaults read from the compiled pages,
and ordinary changes of Customize (saved views, cards on Today, the menu,
the order of columns, numbering) that a setup makes last.

## What it does

- Letters are 13 px or larger on the ordinary screens; steps run in a dialog over the record.
- A new setup may choose compact All and All columns saved views with ordinary
  Customize changes. Generated stage chips take the chosen unfiltered view;
  existing named and base layouts show all their authored columns. A form
  shows six boxes where all its required answers fit.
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
- An explicit first unfiltered All view is an ordinary saved design, chosen
  together with All columns for a wide new list. Both offers are validated
  together; never trim a saved, shared-query or base arrangement at runtime.
  Display keeps explicit all and title-only choices until Reset. Removing
  both views removes the slot, recreating it once; filtered tabs retain an
  implicit unfiltered All if needed.
- The day robot chooses one actual future period for the quote and the hold,
  verifies the start is still in the future before Hold, and waits for that
  start before Hand over. It no longer creates a fake one-minute mismatch.
- The owner's 2 January presentation ruling is recorded in ADR-0087 P1:
  short captured civil times by default, exact IANA/offset/precision on demand,
  no conversion. Relevant warnings and amount/confirmation facts stay visible;
  long non-actionable explanations are disclosed on demand.
- Unarranged records lead with up to six short governed facts, including the
  actual authorized booking role and resource state; no inferred unit, raw id,
  or duplication of title/subtitle. Saved layouts and explicit header fields
  stay where their design placed them. A status-only next sentence no longer
  fills a separate large card. Only note-free positive feedback is compact.
- Related is the existing composition rail, with unarranged, already offered
  named references and opt-in navigation-only engine parts. A denied name
  is not a link. Raised-from provenance marks only bounded fully readable
  origins; no new query is made merely to arrange a page.
- The synthetic trailer shop adds two ordinary configured fields: Fulfilment
  (Customer pickup or Delivery) and Destination. Its ordinary saved compact
  list shows customer, fulfilment, destination, dates and status; All columns
  is retained. An actual robot enters Delivery and a fictional works site,
  then proves unassigned, held, booked, and in-use equipment through the
  authorized booking read. These are configuration choices, not rental-specific
  renderer logic. The drafter is told to include actual delivery/onsite location
  when relevant, not on every business's forms.

## Proof so far

`test/postgres/app-quality-day.test.ts` does six jobs in a made-up trailer shop
and measures and draws each page. Prior baseline: 85 clicks, 30 boxes typed.
The recovery first completed all six jobs on 5a2af8e934 (62 clicks, 28 boxes,
58 recorded steps), but the no-failed-request gate was red. On exact
6fa28d131f, all six jobs again completed: **64 clicks, 28 boxes, 57 recorded
steps** (3, 3, 11, 12, 9, 26 clicks respectively). 106 desktop/phone page
observations, 97 actual screenshots, zero overlapping controls, initial
12 visible menu links. This is not an all-green after result and is above
the approximately 45-click target. The robot now skips some redundant presses
and entries, so the older 85-click comparison is not an isolated UI effect.
The 6fa list and record images prove short visible timestamps and closed long
explanations; the owner asked for a more compact hierarchy and visible actual
equipment/destination. The new setup performs two additional real business
entries; its day must be measured again, not compared as identical work.

Both full runs failed the final cleanliness assertion with two
`net::ERR_ABORTED` fragment POSTs in choosing Location (purchase order and
job). On 6bc34d01fb, a separate pinned real Chromium probe reproduced that exact
failure: the server supplied the ordinary page-fallback header before the
response body ended, so a native submit canceled its own fragment POST. The
corrected browser reads the body before native navigation. The same probe
then observed a completed fragment before one actual native submit, with
no aborted request. Existing picker, payment, and native disclosure tests
also passed. The full real Postgres/browser gate is still owed on the new
source. No exception has been added to the cleanliness assertion.

Recovered run on 8b24bbb4ea installed the local PostgreSQL fixture and
enrolled a passkey, then failed before the first job at staff sign-in
(253.7 seconds, no job counts or screenshots). A separate loopback TLS
probe with the pinned Chromium 149.0.7827.55 isolated inherited proxy
environment: localhost answered, the fixture's ERP hostname did not.
Scoped proxy-variable unsets made both local TLS origins answer with the
unchanged host resolver and certificate pin. The later full runs enrolled
and signed in normally; authentication and assertions remain unchanged.

Local focused tests in `test/unit/menu-suggestion.test.ts` passed separately:
made-up type quality warnings, paper worklist replay/idempotence, preservation
of chosen column order, and initial scoped currency (4 tests, 4 pass).
The recovered focused list display tests passed 5/5, including a wide
authored view's actual headers, all/title-only/reset; shared query actual
headers passed 1/1, including blank or title-equal fields. Made-up 10-column
compact/full view authoring, deletion/recreation and filtered-view
retention plus paper worklist replay passed 2/2. Local evidence only.
`node scripts/regen-shared.mjs --check` passed after moving the 600s day into
its own provisional shard 916. The artifact-count gate needs Batch 315's
repacking at the join; do not queue or relax it.

## Open gates

- Both TypeScript projects, especially types-postgres, booked-record-draft,
  date-time-field and the newly added integration company-date regression.
  The first type check ran out of Node's default heap; the larger-heap run
  waited for the shared lock and was withdrawn, not passed.
- Run all six browser jobs again against a real local PostgreSQL fixture;
  do not claim the target or cleanliness until all gates pass. Collect real
  counts and renders and compare to the approved mockup
  `docs/design-notes/visual/mockup.html` and visual design note. The current
  focused record facts and booking role tests passed; the final actual
  destination/unit screenshot and full browser gate are still owed.
- A related named invoice on a non-cost rental owner is still owed as a
  general, authorized read. Existing `RecordInvoiced` contains actual
  invoice ids, numbers and issued status, but the present Costs-only
  reader is not a reason to expose it on an unrelated page. Reuse an
  admitted generic provenance reader or add a bounded authority-scoped
  relationship block with negative rights/tenant/company tests; do not
  fabricate incoming document links from aggregate counts.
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
