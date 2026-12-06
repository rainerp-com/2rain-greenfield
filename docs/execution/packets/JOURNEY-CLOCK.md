# JOURNEY-CLOCK — the rental invoice journey failed on main from 07:00 UTC
Status: FIXED

Tier: CI (full)

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47630359698

Branch: `fix/journey-clock`

Base: `3ce189bc5` (origin/main, PR #197 merge)

## Cause (test defect, class A)

- The test dated the fee note to the UTC date 24 hours ago:
  `w.dateNote(noteId)` with the default `daysAgo = 1`, which is
  `new Date(Date.now() - DAY).toISOString().slice(0, 10)`
  (`test/helpers/billing-drafts-world.ts:537`).
- The company calendar is America/Edmonton, and the hire's periods start at
  Edmonton midnight (`civil(..., midnight)`, `billing-drafts-world.ts:54`). The
  last quoted day of a hire returned today is earned on Edmonton's today:
  `earned_through = business_day(company, periodEnd - 1µs)`
  (`db/migrations/0093_open_item_taxed_posting.sql:131-137`).
- Posting refuses a supplied line earned after the document day
  (`db/migrations/0102_ledger_cost_objects.sql:608-610`, `openItemPost.unearnedSuppliedLine`).
- From 00:00 to 07:00 UTC, the UTC date 24 hours ago is Edmonton's today, so
  posting passed. From 07:00 UTC onwards it is Edmonton's yesterday, so the note
  was dated the day before the last day it bills, and posting refused. CI on main
  ran either side of 07:00 UTC on 2026-12-06.
- Reproduced locally at 08:43 UTC: `earned_through` 2026-12-06, document date
  2026-12-05, refused in both subtests (`:292` late return, `:409` fenced).
- Not a product defect: a user who issues the invoice on the return day dates it
  on the company's today, which equals the last line's `earned_through`, so it
  posts. The refusal is right for a note dated before the day it bills.

## Fix

`issueNote` dates the note to
`north_star_internal.business_day(tenant, environment, COMPANY, now())`: the
company's business day by the database clock. That equals the last line's
earned day at any hour. From 00:00 to 07:00 UTC it is the same date the old code
chose, and from 07:00 UTC it is the day the line is earned. If midnight passes
between Generate and Issue, the document day moves later, which still posts.
Nothing the test proves is weakened: late days at the daily rate, the prorated
part-day, one balanced entry, void, and the same lines drafted again.

## Gates

- Local run at 08:44 UTC (the side that used to fail): pass 5, fail 0.
- tsc, eslint, prettier: clean.
- Evidence (files mode): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47629816055 (green).
- Full CI on `0c2e784b9` (the test fix; later commits are docs only): green.
