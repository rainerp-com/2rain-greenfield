Verdict: ACCEPT
b7f6839c057815f130f4ab656f5c0798ace66721

One security read of `9ac35638e0..b7f6839c05`, by reading alone: no test, control or measurement was run by the reader. `0397` = `db/migrations/0397_outside_lines.sql`.
Nothing found lets anybody outside read what no owner signed, or another company's records. Everything is still closed. Points A to E belong before a page opens; none needs a new round.

## The eight questions
1. **The statement.** Every table, column and alias goes in by `%I`; labels, units, choices and the pattern by `%L`; tenant, environment, company, stages and the record are parameters. Text that is already made is only passed on as an argument, never read as a format again.
   The column of a link is `nsm_c_` and a hash of the link's ID (`physicalNameFor`, `storage.ts`), so it cannot be `r`, `l`, `x`, `v` or `n`, nor `place`, and a company does not choose it: a name typed in Customize is a label only.
   Two links never have one column. If one did stand on record and line, the lines are a query of their own: the inner alias wins there and is joined to `l`. No wrong row.
2. **Tenant and company.** Lines: tenant, environment, the record found, not archived, and the company where the type has one. Linked records: the same, each in its own join. A type that all companies share has no company to ask; tenant and environment stay, and the row policy asks both once more.
   A line or linked record whose company is empty in a type that has companies is not shown.
3. **"Not available".** Archived, merged, foreign, gone and empty all come out of one `LEFT JOIN` that found nothing: same words, same place, no kind, no error of their own. Records and lines are counted without regard to it. What differs in time is one look by key, and an empty link differs from the others by no more than that.
   What a linked record that may be shown leaves out (a choice nobody signed, a text like an ID) is missing, not "not available". That tells that a live record is linked, which its other fields tell already.
4. **A right that comes back.** Accepted, no harm found. The rights are those of the person who signed and of nobody else; another person's right in between counts for nothing. A design changed in between is planned anew whatever the rights are: what was dropped is struck and what differs waits for a yes.
   The door is asked before and after each read, so a right lost meanwhile gives nothing. One surprise remains: point C.
5. **Amounts.** On lines, money and decimal numbers are found by the type of the field. Calculated fields, totals and roll-ups have no column and stay in as "worked out". Amounts of a linked record are not offered at all. A company's own amount asks for the price lists and is named to the owner under "amounts that go out".
   Not known as amounts, as on the record itself: a whole number, a quantity and a text that somebody uses for a price or a cost. The owner reads their names, no more. A cost that a design copies into another field rests on `COST-FOLLOW-1`; the record rightly says that this comes before any page opens.
6. **Signing without a right.** The part stays off on every way: `outside_out` is the only source, and lines that are off take their fields with them. That it says so is true only AFTER the yes: point B.
7. **A linked record needs no yes of its own.** The owner reads WHICH fields, by link and name ("from the linked record: Machine · Name"), and nothing false. They do NOT read that the record need not be on the site itself: point A. Archived, it is gone with the next read. No longer shown by its own view, it still stands beside the job.
8. **Cost.** 24 records or one with 100 lines, each link by its key; at most 16 parts and 8 fields of lines. Limits are the visitor's: six connections, two seconds each. A record with very many lines is read and sorted whole at each visit, and ends at two seconds with no page rather than a wrong one. The new cost is in the rights: point D.

## Before any page opens
- **A. Tell the owner, in the words they sign** (`outside_said_beside`, `0397:263`), whenever a linked record is shown, for example: "A linked record is shown there also when it is not on the site itself." Beside a view "where Show on the site says yes", an owner can well believe that a machine without that yes is nowhere to be read.
  It matters because the usual ways out are not there: the new comparison test itself notes that a record which is linked to is not archived by its button. What works is to take the part off the view, or to empty the link. Say that in the form too.
- **B. Say before the yes which part will be off.** `outside_door_shown` names a missing right only for a door that was opened. An owner who lacks the right to the price lists signs "with Charge" and learns afterwards that it is off. Ask the same rights of the signer beside the terms, or let the record say "after opening".
- **C. Say that it comes back.** "Left out, for whoever opened these pages may not read it now" (`apps/web/src/outside-door.ts:94`) should add: "It is shown again when they may." Else somebody who took a right away to take a part off gives it back for another reason and shows it again unknowingly.
- **D. Ask each right once.** `outside_out` (`0397:20-25`) asks `outside_held` for every item of ALL views, two or three rights each, twice per visit; most are the same few rights. The limits (64 views, 16 parts, 8 fields of lines) allow some 3,000 questions each time, each with a query of its own inside. The times in the record are of a small design.
  By reading, a large design could come near the two seconds, and then every page fails for everybody. Cure: in `outside_out` first collect the DISTINCT rights of the plan, ask those, and leave out the items that need a missing one. Then measure one visit, and six at once, with a design of 30 views.
- **E. Addresses.** An address of a linked record is offered (`PRINTED_KINDS`, `linked-names.ts`), signed and shown in the preview, but the reader knows no such kind and leaves it out without a word. The same holds for an address of the record itself since `0396`. Nothing leaks; the owner is told more than visitors see. Name it as left out, or do not offer it.

## The join with OUTSIDE-1-PICTURES
The record names the right functions. Three things to hold on to:
- `outside_plan_reads` is new here and laid over `outside_reads`; whichever comes later must keep `reads` AND `asks`. If `asks` is lost, every part goes out without its right being asked, and nothing turns red but the tests of this piece: run `outside-lines` whole after the join.
- `outside_out` and `outside_door_shown` must stay as they are in `0397`, and `outside_which` of the pictures repeats the condition of a record, which is unchanged here.
- Both migrations have the number 0397, and the controls name files: count again after renumbering.

## Checked in the evidence
- The texts of all 82 controls of the three evidence files stand exactly once in the files they name; 2,713 entries under `db/migrations` = 2,668 + 45.
- The older controls only moved to `0397`; one was adapted to the two new kinds and still means the same. No older test was made weaker.
- The preview test compares what staff see over HTTP with what the visitor's login reads, on tables as an installation makes them.
- RULE ZERO holds: made-up types only, no name of a type, page or trade in the migration or the reader; a company makes the same with "Show outside".
