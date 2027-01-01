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
  actions belong to a part. Two companies cannot supply half a condition
  each. The separate form for choosing start and end dates follows later.

## Database and access

The original packet records keep their own numbers. At this join the
company rows and reads are 0527 and 0528. Checks on an action are 0529
and 0532. Item tracking, paired movements and returns are 0530, 0531 and
0533. The queue for changing the live version is 0534. The program
write check and the check for stored values are 0535 and 0536.

No part is switched on for a company here. No new sign-in path, automatic
payment or autonomous accounting is enabled.

## Checks

Independent reads cover the individual pieces, the combined company
and stock rules, and the 914 groups retaining all 2,157 general database
test files. The checks of the tracking explanations, the setup rules
and the updated control for what can be put back ran on the joined code.
The build, type checks, all unit groups and architecture run before the
full pull request run.
