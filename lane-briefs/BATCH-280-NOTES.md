# Notes for joining batch 280 (JOURNAL-READY-1, ONE-SHOP-ROLE-1, ROLE-PDF-1, SOLE-GIVER-1, READ-LINK-90-1)

## JOURNAL-READY-1 (REVISE at f8f8cfa7e, two points)
1. Migration 0353 belongs to 278: the next free number, and 16 controls name the file.
2. `CLASSIFIED`, the count of tables, the schema picture and the shards are made anew on the joined text.

## For all
`staff_member_closed_part` and `staff_part_waits` are stated again by several pieces of 278, 279 and 280: ONE last text holds the rows of all.

## READ-LINK-90-1 (design accepted with eight rulings, code to be read)
1. Migration 0353 belongs to 278: the next free number.
2. `contact_version_allowed` must hold three things at once: 0349's `linkedNames`, 278's `NOT contact_paper_ended(v)`, and this piece's R2. The last whole text wins without a conflict: test the three together.

## ONE-SHOP-ROLE-1 (approach accepted, three points)
1. Migration 0353 is claimed five times (278, ROLE-PDF-1, SOLE-GIVER-1, JOURNAL-READY-1, this) and reader 261 three times (278, ROLE-PDF-1, this).
2. `staff_choice_grants` is stated again here AND in ROLE-PDF-1: no conflict, and the later text silently drops the other tick. One text with both; test a role that holds both ticks and one that holds each.


JOURNAL-READY-1 ACCEPT 5241522d5 (1208735ce): takes the next free migration number, 19 controls name the file; staff_part_waits also restated by ROLE-PDF-1, ONE-SHOP-ROLE-1, READ-LINK-90-1, STAGE-BILLS-1; STAGE-BILLS-1's test "only a person presses the stage" runs on the joined tree. TO TELL THE OWNER at the 280 report: no page lets an owner sign for the daily run yet (bills too), so nothing is prepared until such a page exists.

ONE-SHOP-ROLE-1 (review da09326f3, section join): ROLE-PDF-1 first; ONE last text of staff_choice_grants (both ticks) and staff_part_waits (rows `ownResult`, `rolePapers`, READ-LINK-90-1's `readableDays`, everything of 279); test a role with both ticks and with each, one open and the other closed. Its twelve older controls and `own-result-its-own-yes` name the file with the LAST text; nine were not run red. `staff-role-draft.ts` / `roleTicks`: `ticksOffered` and `papersOpen` become one list with both filters.

READ-LINK-90-1 ACCEPT 67d4a2943 (7da41a247; five join notes in its file): `contact_version_allowed` last text keeps `linkedNames` (0349), `NOT contact_paper_ended(v)` (278) and `contact_frozen_source(g, ...)`; test with one 90-day link: a removed line still reads; customer changed from Maple Farm to Oak Hill: dead at the next press, also when the page is open or answered, and stays dead when set back; "Links to send again" does not offer that paper. `staff_part_waits`: also STAGE-BILLS-1; every piece's closed-door test on the joined tree, `onNoForm` likewise. New signatures `contact_links_ended`, `contact_outstanding_grants`: 278's callers use the old shape. SOLE-GIVER-1 also edits staff-identity-http.ts. Filed: an index on contact_decisions(grant_id).

ROLE-PDF-1 ACCEPT 4305736a3 (514cb22b2), BUILT 4e4942a3c, SOLE-GIVER-1 ACCEPT b1ca8303d (724b58c25): `document_publish_stage` is stated again by ROLE-PDF-1 AND FILE-OFF-1 (281): one text with both checks. The old body of `document_module_generated_allowed` lives in `document_module_paper_allowed`: later changes go there. Joined test: a "Correct time" role that also has `makePapers`, `ownResult` or shared names cannot be self-given. Words at the join (SOLE-GIVER-1): with an owner and one Admin the page says "ask them" although an Admin does not hold the right: say the real way out on the page.

## ONE-SHOP-ROLE-1 ACCEPT cd2cf04f3 (review 9247a7ff2)
It already contains batch 278 (5201e4258), migration 0356 and reader 262 (279 has its own 0356: renumber). Join it AFTER ROLE-PDF-1.
- ROLE-PDF-1 beside it: ONE last text each of `staff_choice_grants` (both ticks) and `staff_part_waits` (rows `ownResult` and `rolePapers`, READ-LINK-90-1's `readableDays`, everything from 279); a role with both ticks and with each alone; the controls on the two name the last file.
- One list of ticks with both filters in `staff-role-draft.ts` and `roleTicks`.
- Show `own-result-billed-by-still-asks` and `link-later-asks-by-its-own-uses` red.
- Shards 730, 731, 596, 602 got one more test each: look at their seconds.
- The line `storageTarget` in serving-gateways.ts goes into 278 by itself: no conflict to be lost.
