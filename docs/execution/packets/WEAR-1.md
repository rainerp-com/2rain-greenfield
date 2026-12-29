# WEAR-1: other ways of wear for what a company owns

Status: DESIGN
CI tier: pull request
Branch `packet/WEAR-1` from b4d5630f7. Critical: money. Migration 0408 for now (the join renumbers).

**A company adds this by** putting the button "Choose how equipment wears" on a page and choosing another way for one asset, or for all new equipment on an account; **sees then** the amounts month by month before the yes; **and without it** wear is the same amount each month, as today.

## New functions, rights and logins, for the owner
**None.** No new right, login or grant, and no new function that a login may run. The press goes through the operation "Put asset in service" (right `assets_configure`, given by name only), the reading through `platform.fixed_asset_review`. Two append-only tables and one fixed catalogue, none with a grant. No new kind of change; the button is an entry of the catalogue, placed as any other.

**RULE ZERO.** Blocks: the button catalogue (`STEP_CATALOG`), the asset register, the review of a step. The button can stand on every record type, also one made this morning; the register asks an account and a number, never a type. Nothing in `workspace.ts`, and no field more on "Put asset in service".

## What is widened
| Shared thing | Today | Becomes |
|---|---|---|
| ways | one word in a check, one sum in SQL | table `platform.wear_ways`: name, words, whether it takes a rate, the function that works it out. A third way is a row and its function; the register names none |
| asset | way `straightLine` | also a rate (percent a year) and "half in the first year" |
| later change | impossible | `platform.fixed_asset_wear_changes`: from which month, way, rate, what it stood at. The asset's own row never changes |
| group | - | `platform.fixed_asset_wear_choices`: a way for each equipment account, by version |

A group is an equipment account: every asset has one, whatever it is or comes from.

## The figures
One question everywhere: `fixed_asset_month_amount(asset, month)`. Preview, post, run, disposal and back into stock ask it.
- **The same each month:** the arithmetic of 0191, untouched, so an asset of before is the same to the cent.
- **Falling:** `spreadDecliningBalance` (yearly opening value, twelve months from the month it is put in service, change to equal months where that is more), stated in SQL in whole numbers. Rate above 0 up to 100, four decimals.
- **Half in the first year, for every way:** the first twelve months take half of what the way gives them; from month 13 the way starts again on what is left. The half that was left out comes at the end: the wear runs **six months longer**. 1,200.00 over 24 months: 12 × 25.00, then 18 × 50.00. Needs a life of 12 months or more.
- The last month always ends at the value left over.

**For the reader to settle.** "First year" is the first twelve months of the asset, as in `spread.ts`, not the company's financial year. The other reading of half a year, the same end with higher months after the first year, was not taken: it would change what a month costs because of how the first year is counted.

## Choosing
Asks: company; the account, or one asset by its number (exactly one; on a record that is an asset its number is filled in); way; rate; half in the first year.
- **For an account:** what is put in service there from now on takes it. What is in use keeps its way; the review says how many. It shows the months of an example of 1,000.00 over 60 months, said to be an example.
- **For an asset:** from its first month that is not booked, and the review names that month. What is booked stays. A table: month, now, then, over the whole rest. The end stays where it was, unless "half" is chosen anew.
- **Half** can be chosen or taken off only before the first month is booked. An asset within its half year cannot change its way: refused, with the way out (undo its months, or wait until month 13 is due).
- **Put in service / becomes own equipment:** takes the way of the account. Its review tells the way and the months, only where that is not the way of today. The register's list names another way too.

## Refusals, in words
No or both of account and asset; no such asset or account; sold, taken back, fully worn; no rate, a rate for a way without one, a rate out of bounds; half with less than 12 months; half after a booked month; change within the half year; the same as now ("nothing to change"); something changed since the review.

## Once only, two people, undo
- The key of the form is the key of the operation: one form counts once; its receipt says so.
- The yes carries the digest of the whole answer (first month, both columns, version). It is worked out again under the asset's row lock, which posting takes too. A month posted meanwhile: refused, nothing changes. For an account: the version, under the books row, which "becomes own equipment" holds as well.
- A run confirmed on older amounts posts nothing for that asset (`previewChanged`, as today) and is read again.
- **Undo:** choose the way of before. Months turned back are booked again by the way that held for them. Of several changes the last one said counts from its month on.
- Withdrawing asks today's things: every month turned back first, so nothing of the wear is left.

## Taking it off, a changed design
The button goes from the page; assets keep their way, the choices stay in force and "Put in service" still names them, so nothing wears in silence. Set the account to "the same amount each month" first to end it. Put back, everything is there.

## Companies and rights
Each table has the company in its key; account and number are looked up in the company of the press. Without `assets_configure` there: no button, no figure.

## Cost on 10,000 records
A run asks one sum per asset; falling takes one short loop up to that month. Measured before BUILT. The review of an asset is at most 1,206 rows.

## Tests ("done when")
`test/postgres/wear-ways.test.ts`: SQL against `spread.ts` on several hundred drawn cases, with and without half; a third way made up in the test; assets of before equal in every month; falling 30 % to the value left over without a jump; half gives half of the first year; change, undo, withdrawal and disposal in the middle with the ledger to the cent; two people at once; company 2 sees and gets nothing. `test/postgres/wear-ways-button.test.ts`: a made-up type, button added, pressed, taken off and added again; a company without it has the same pages; own equipment takes the way of its account.
Controls (money, once only, companies): amount of a falling month, half, end at the value left over, change after a booked month, digest under the lock, other company's asset.

## Left out
Wear for the tax return (`cca.ts`, TAX-BOXES-1). Another life or another value left over for an asset in use. A change from a later month than the first unbooked one. Wear by use (a row and a function later, with a figure to ask). If somebody changes an account's way between the review and the yes of "Put asset in service", the asset takes the new one; nothing is posted, and every run shows its amounts first.
