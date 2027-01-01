# APPROVE-FAST-1 reads a fixed design once for repeated checks

Status: BUILT, focused checks and independent read passed at b3e423259c
CI tier: pull request
Base `c6152bfa7c`. The report is `open-approve-tries-every-act` on the board.

## For the owner

The same checks still run before approval. Every action keeps its own trial,
permission check, transaction and result. No step moves to the background.
Customize still offers the same steps and billing choices. No database change,
new permission, feature opening or change to the books.

## How the blocks work

The interpreter uses the same formula rules when reading permissions,
preparing a write, checking it and reading the trial day. The first successful
parse of a fully frozen data object now supplies those rules again. The key
is the object itself, held weakly. A different object is checked afresh. A
mutable child or a getter prevents reuse. The parsed rules are frozen too.
Every selection by operation, relation or changed field still runs separately.

When Customize offers linked steps and stages that prepare bills, both forms
read the same list of steps. A failure still reaches each form separately.
The stage form reads the design's buttons once on its first action. A later
visit to a changed design starts over. These are standard choices in Customize
on any design that offers the corresponding actions.

## Focused measurements

The board observed a 75 second approval on the large lost-unit setup. I made
that design once with `lostRelease()`, including the final step, and saved
the normalized definition and its formula projection for both measurements.
It has 77 types, 410 operations, 28 eligible stage actions and one formula
binding. The setup time is outside the measurements. Times below are CPU
milliseconds from Node 22 on a shared machine.

| Work on the same input | Before | After |
| --- | ---: | ---: |
| Read bindings and select matching rules for all operations three times, reading the day on each match | 89 | 1 |
| Prepare the linked steps and the billing stages on one visit | 5,672 | 1,923 |

The first formula parse was separate in both cases. Each sweep found two
matches. Serialized bindings, choices and steps matched byte for byte.
These samples isolate the two repeated tasks.

## Approval with PostgreSQL

I removed the last linked step of Undo report lost, drafted it again and
timed approval on separate copies of the same synthetic database. Both
versions approved the same displayed change and completed the same 975
scenarios without skips. At c6152bfa7c and b3e423259c respectively, elapsed
time was 1,516 and 938 seconds, and Node CPU time was 444 and 300 seconds.
The shared machine's load varied. An unchanged database check also ran
faster on the second pass. This pair cannot predict the improvement on the
owner's machine or reproduce the reported 75 seconds.

PostgreSQL counted 573,674 and 573,878 statements, including three extra
committed updates in the second run. Trial IDs vary. One search check
advances a price list row until its revision digits occur in no searchable
item ID. The extra updates are consistent with this variation. The grouped
measurements cannot identify their exact source.

## Checks

The formula unit checks reuse, immutability, changed nested data, changed
dates, getters and repeated invalid inputs. The billing unit compares the
same offers through both callers, then removes the stages on another edit.
The two controls discard the previous parse or wrongly accept a shallow
freeze. Neither depends on timing.

Both unit files, build and type checks passed in 53125058543. Both
controls passed in 53125064731.
