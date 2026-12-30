# WEAR-1: other ways of wear for what a company owns

Status: BUILT (gates green in this sandbox; one read of the code and the full run are owed)
CI tier: pull request
Branch `packet/WEAR-1` from b4d5630f7. Critical: money. Provisional: migration 0408, test shard 859. Design read: REVISE at 85e9af18d7, its four musts and the shoulds are in here.

**A company adds this by** putting the button "Choose how equipment wears" on a page and choosing another way for one asset, or for all new equipment on an account; **sees then** the amounts month by month before the yes; **and without it** wear is the same amount each month, as today.

## For the owner: new functions, rights and logins
**None.** No new right, login or grant, and no new function that a login may run. The press goes through the operation "Put asset in service" (right `assets_configure`, given by name only), the reading through `platform.fixed_asset_review`; both exist.
**To hear:** whoever has `assets_configure` can now also change the coming wear of an asset in use. What is booked stays.
**Closed in the real sign-in:** a button of an engine waits there for a review of its own, whatever kinds are opened (`holdsClosedPart` and the same list in the database); tested with this very button.

**RULE ZERO.** Which blocks make this? The button catalogue and the asset register. Can a company build the same without us? It places, words, moves and takes off the button on any record type; the test's type is "Harbour logs", which no code names. Nothing in `workspace.ts`; no field more on "Put asset in service".

## What stands where
| Thing | Where |
|---|---|
| The ways | `platform.wear_ways`: name, words, whether it takes a rate, its function. A third way is a row and a function, by migration; the test adds one and changes nothing else |
| On an asset | `method`, new `rate` (percent a year) and `half_months` |
| A later change, or taking it back | `platform.fixed_asset_wear_changes`, append-only. The asset's own row never changes |
| The way of an account | `platform.fixed_asset_wear_choices`, by version |
| The button | `chooseWear` in `step-catalog.ts`, its half `wear-step.ts`, the words `wear-words.ts` |

**One amount, one length.** `fixed_asset_months` answers what a month wears, `fixed_asset_last_month` how long it runs. Six places ask the length and no longer `life_months`: the preview, the posting, the disposal, the review of a disposal, "fully depreciated" in the register, back into stock. The register's functions keep every other word: 0408 changes single clauses of the text that stands, each found exactly once, or it stops.

## The figures
- **The same each month:** the arithmetic of 0191, untouched. Held against `fixed-asset-depreciation.ts`.
- **Falling:** each year a share of what is left, with the change to equal months where that is more. Held against `spreadDecliningBalance`.
- **Half in the first year, over any way:** the first **financial year of the company** takes half of a year's wear, over the months it has left (`halfFirstYear` in `spread.ts`, `wear_months` in SQL). From the next month the way starts again on what is left, over the life less six months. The months are kept with the asset, so a later change of the calendar moves nothing. Needs a life of 12 months or more.
- 12,000.00 over 60 months, ready in October, year ends in December: 1,200.00 in the first financial year. 10,000.00 falling 30 % to 1,000.00: 12 x 250.00, 12 x 175.00, 12 x 122.50, 24 x 101.25. With half: 3 x 500.00, 12 x 212.50, 12 x 148.75, 30 x 105.50.

## What a person can do
- **One asset:** from its first month that is not booked, to the end it had. A table shows every month, now and then.
- **"As before the last change":** while no month is booked under it; what was before holds again to the cent. Later, choosing again is a new change.
- **Half** is said before the first month is booked. Within that financial year the way does not change: refused, with the way out. For an asset with half, a new way with that question left empty is refused with “Answer Yes … that is enough”; only who says no is sent to take booked months back.
- **New equipment on an account:** what is in use keeps its way, and the review says how many. The months shown are an example of 1,000.00, and say so. "Put asset in service" and "Becomes own equipment" then tell the way and every month before their yes; without a choice both read as before.
- **Off the page:** choices stay in force and "Put asset in service" goes on telling them.

## Once only, two people
The form's key is the operation's key. The yes carries a seal of all that was read, worked out again under the asset row (which posting takes) or the books row (which "becomes own equipment" holds). Order: asset row, then books row. A run confirmed on older amounts books nothing for that asset and is read again.

## Tests
- `wear-ways` 19: 600 drawn wears, SQL against TypeScript to the cent; both hand examples; 1, 3, 9 and 12 months left, a year that ends in June; change, take back, withdraw, sell, two people, two companies.
- `wear-ways-before` 1: four assets with booked months from before the migration, every month to the end.
- `wear-ways-button` 12, as a person presses it: added, pressed, taken off and put back through Customize; the other company and a missing right.
- `wear-ways-own-equipment` 6: takes the way of its account; back into stock after more months than its life.
- A company without the button: its compiled release is byte for byte what it was (`company-rule`); two pins of what Customize and the assistant offer moved, compared line by line: additions only.
- **Controls** (`WEAR-1.expected-red.json`): seven, each its exact red with the repository's runner: half is half; not sold before it is worn; a yes only to what was read; a booked change stays; an asset of before is the same; own equipment as read; the plan needs the right. The older `mc-wear-before-the-way-back` too.

## Gates (this sandbox: Node 22.22.2, PostgreSQL 16 without Docker)
- **PostgreSQL, on the final migration:** the four new files (19, 1, 11, 6); fixed-assets 24, fixed-assets-product 19, asset-lines 10, asset-void-guard 8, intercompany-reversal-asset 7, own-equipment 11, own-equipment-beside 10, merge-records 15, ledger-close 23, staff-housekeeping 7, books-gaps-money 7, books-gaps-journals 6. The database snapshot check passes.
- **After the code read (words of one refusal, no line of SQL):** `wear-ways` 19 and `wear-ways-button` 12 again, the new case red without its line; types of both projects, eslint, prettier.
- **Without a database:** types of both projects, eslint and prettier on touched files, boundaries, app release check, `regen-shared --check`, `check-expected-red.sh`; every compiler file; the architecture files; about 35 unit files that read the schema, the migrations, the button catalogue or the assistant's words. The rest of the unit files and the integration files were not run.
- **Red here for a reason of this machine:** `dependency-boundaries` (3) and `repository-hygiene` (1) want a real Docker; `ci-checkout` (1) wants the whole history, and this copy is shallow; `check-records.sh` stops for the same reason. Not run: `test-lock-observability`, `preflight`, `record-claim-fidelity` (they do not end here).
- The new button was read and pressed through the pages' own forms, not in a real browser. No run on GitHub.

## Decisions, one line each
- `mc-wear-before-the-way-back` of MADE-COST-1 follows its line into 0408; four controls on clauses are pinned by name.
- Half with a life under 12 months is refused, also through the account's way: nothing wears otherwise than chosen without a word.

## Test it yourself
1. Give your role the fixed asset rights. In Customize put "Choose how equipment wears" on any page.
2. Press it: an asset's number, "Falling", 30. Read the months, say yes. Press it again, "As before the last change".
3. Choose falling with half for the account 1500, then put a purchase in service: its months stand in the review. Book a month and look at the run.

## Left out
Wear for the tax return (TAX-BOXES-1). Another life or value left over for an asset in use. A later start than the first unbooked month. Wear by use.
**Filed:** if an account's way changes between the review and the yes of "Put asset in service", the asset takes the new one: nothing is booked, the answer names it, every run shows its amounts first. The preview of a run was slow before this for thousands of assets (2,000 took about 1.4 s, it grows faster than their number); this adds up to a quarter for equal months. **Many falling assets:** 2,000 of 120 months at 30 % took 1.7 s in month 24 and 1.9 s in month 114 (with half 1.8 and 2.0 s), equal months 1.8 s in both, on one machine, the middle of three. The join with BOOKS-PARTS-1 puts `chooseWear` into the part "Fixed assets".
