# BATCH-312 — Put a part away without losing what people recorded

Status: BUILT
CI tier: pull request

## For the owner

A shop wants new items to use pieces. It cannot hide Units while an old
record still says 8 kg, even if the record is archived. Once every item
uses pieces, new items start with that choice. Bringing the option back
also brings back its place on the form.

One company can finish work under a part that is ending while another
keeps using it. A return belongs to its original company, slip and line.
If an item has switched from batches to individual tracking, an unknown
batch cannot stand in for a serial number.

## Joined work

- PARTS-1 and PARTS-1-SLICE-2 cover the design, ordinary edits, read
  restrictions, file imports and the check on a program's own write.
- PARTS-1-SLICE-3 checks stored values before a release can hide a field
  or choice. It keeps earlier values intact and restores form positions.
- PARTS-2-JOIN-1 combines ROWS, READS, PRESS, FOLLOWED and MOVES. A search
  spanning companies cannot reveal a field missing from one company.
  An approval, a standing instruction and a return check every company
  involved. The stock check keeps the correction reason and the lot or
  serial number separate. The setup check explains date limits after a
  company changes how it tracks the item.
- PARTS-2-STATEMENT declares which fields, dependencies and finishing
  actions belong to a part. The form for choosing its dates follows later.
- COPY-LEFT-2: one press for many skips a record the person may not open.

## Database and access

The original packet records keep their own numbers. At this join the
company rows and reads are 0528 and 0529. Checks on an action are 0530
and 0533. Item tracking, paired movements and returns are 0531, 0532 and
0534. The queue for changing the live version is 0535. The program
write check and the check for stored values are 0536 and 0537.

The records of the pieces list the other functions. These complete the list:

- Written again at 0528, with the callers they had: `stock_parts_on`,
  `stock_parts_shown`, `stock_part_set`, `stock_reason_set`,
  `stock_reasons_shown`, `guard_active_release_pointer_swap` and
  `under_way(uuid,uuid)`. Who asked for a reason now stands in `part_rows`.
- New at 0528 and 0530, for the database's owner alone: `part_owner`,
  `part_scope`, `part_things_now`, `part_table`, `part_written_here`,
  `part_requests_back`, `part_row_kept`, `stock_part_id`, `part_required`
  and a second `under_way`, which also takes a company.
- New at 0537, for the page login and the login that checks a release:
  `part_boxes_held`, the count of stored values. 0532 writes
  `stock_company_move_begin` and `stock_company_move_whole` again.

No part is switched on for a company here. No new sign-in path, automatic
payment or autonomous accounting is enabled.

## Checks

Independent reads cover the individual pieces, the combined company
and stock rules, and the 914 groups retaining all 2,157 general database
test files. The checks of the tracking explanations, the setup rules
and the updated control for what can be put back ran on the joined code.
The build, type checks, all unit groups and architecture run before the
full pull request run.

The last review traced a hidden input to the active release and the
company of the form. Both sign-in checks keep the new part choices
closed. The individual checks cover the 13 additional language decisions,
the new reader and the database control. A return number stays with
its return and original line. Inventory posting reads the operation list
once for the same release. The refusal and merge inventory checks passed
all 17 cases.

Batch 311 at 5745e120cd is in, with main and 13 unit parts. Two readers
who wrote none of it accepted what followed the earlier reads, last at
d9f6a80f4c. One small thing stays: on the day a company changes how it
follows an item, a company whose clock is behind sees the older boxes on
the correction form for some hours. The posting refuses; nothing is wrong.
