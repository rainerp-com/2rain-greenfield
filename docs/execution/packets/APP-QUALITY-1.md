# APP-QUALITY-1: every app set up in Rain is easy to use

CI tier: pull request
Status: work in progress, stopped on 2 January 2027. Not tested, not reviewed, not ready to merge.

Which blocks make this? None new. Page defaults read from the compiled pages,
and ordinary changes of Customize (saved views, cards on Today, the menu, the
order of columns, numbering) that a setup makes last.

## What it does

- Letters are 13 px or larger. Steps run in a dialog over the record.
- A list of a company's own type shows its stages with counts, seven columns at
  most, whom it is for before the amounts. A form shows six boxes at first.
- A record that was just made opens on its own page. A press that made a bill
  offers the way to it. A booking's next step stands on its record.
- `suggestedWorklists` and `suggestedMenu` work out what waits and where links
  stand from what the engines do, never from a name.
- `appQualityFindings` holds a design to one list of limits. The assistant is
  told them, and mends its own draft once before a person sees it.

## Proof so far

`test/postgres/app-quality-day.test.ts` does six jobs in a made-up trailer shop
and measures and draws each page. Before: 85 clicks, 30 boxes typed. After: not
measured to the end yet; the last run stopped in jobs 3, 4 and 5.

## Open

- Type check, unit tests and the day on the last commit.
- Goldens and generated lists (`node scripts/regen-shared.mjs`).
- Unit tests for the new files.
- The findings as hints of the setup check (`config-told.ts`).
