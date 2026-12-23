# MANY-MAKERS-1 — A second button from one kind of record to another, and one press for all linked records

Status: IN PROGRESS (design, ready to read)
CI tier: pending full
Branch `packet/MANY-MAKERS-1` from `packet/BATCH-263` (088454c48). Critical by content: money when the target is a bill, and the once-store of raised records. Released from the hold by the owner on 2026-12-23 for exactly these two gaps.
Two trades: a repair shop (a job bills its hours and its other costs), a project business (a phase makes a job; a project makes them for all its phases). Also a dealer (one purchase order for parts, one for outside work). No industry word is in the code.

## Found first
- What a bill took is already kept once: the supply key names the record, its LINE TABLE, the invoice type and the line, unique in the database while the line is on a draft or an issued invoice. Two tables never share a key. The binder already allows two tables on one invoice type, and the press already reuses the open draft another button of the record filled. Clocked time has its own button beside them since HOURS-TO-BILL-1.
- So for bills **only the name is in the way**: the button's IDs are made from the two record types alone, and the second is refused as a duplicate.
- For a button that CREATES, the once-store's key is (record, line or none, new type). Two buttons that each copy their own table into one new record share the key "none", so the second would answer "already raised one". That needs the table in the key.
- (b): `perLine` makes one record for each LINE in one press, all or none, and its store and batch are what linked records need. Nothing reads linked records.

## (a) A second button
- *Allowed when* it reads its own line table: a bill of another table (lines, or what lines took), a button that copies another table, or one that makes a record for each line of another table. The first button keeps its IDs to the byte; the second takes the table's name into its own ID, right and Task. The IDs are given once, when the change is saved, as today.
- *Refused in words when* it reads the same table, or no table: it would do the same thing twice. The sentence names the button that is there. Collect (up to 8 record types in one button already) and credit stay one each.
- *Once:* bills keep the one existing record of what was used, untouched. For a created record the store gets one column, `source_table` (migration 0292): the line table that was copied, none for a button without one. The unique index, the read and the restore include it. A row from before has none: it counts for the button that made it, and for any button when that one is gone, so a doubt refuses and never raises twice.
- *Order of presses:* both buttons of a record take the record's locks they take today; onto one draft they add and withdraw only their own rows.

## (b) One press for every linked record
- Declaration, on `create`: `perLinked: { relationId, stateIds }`: the link by which the other records name this one, and the stages they must be in. Copies may read this record or the linked one; the link back names the LINKED record. Reader 199.
- *Which:* live linked records of the same company, in a chosen stage, that have none yet: no live row in the once-store under the linked record, and no live record of the new type that links back to it by hand. The store row is written under the linked record, so the button on a phase itself and this one share one record of what was made, both ways.
- *The review* (the Task's own preview, worked out again at Confirm; when it differs the person reviews again) lists every record by name, those left out because they have one, and "1 more you may not see".
- *May not see:* a person who may not read the linked type is told how many there are and nothing is made. A record of another company that links here is never made and is counted in the same sentence.
- *All or none:* one transaction, as `perLine`. Above 50 it refuses, with the number. Zero refuses in words.
- *Races:* the press takes the once key of every linked record in ID order, then holds each row FOR SHARE, and reads stage, revision and store under them. A phase moved, archived or given its job in between refuses the whole press; the store's unique index is the floor.
- *Not as a step of a list, and not as a due-again follow-up:* refused in words.

## Forms, assistant, approver
The two forms that exist offer the second button (they hid it, because apply refused it); the form for creating gets "One for each linked record", with the link and its stages; the assistant gets the same optional key; the approver reads which table, which link, which stages, the 50 and the "may not see".

## No right is widened
A new button has its own right, copied from the new type's create right, as every button today. Nothing is issued or posted; a person confirms each bill press.

## An app without them
No byte changes: `perLinked` is optional and absent, reader 199 is asked only when it is there, first buttons keep their IDs. Proof: release digests before and after.

## Silent harm, one control each
A line on two bills by the two buttons in any order; one button's press takes the other's lines off; the second raise button blocked, or the first repeated, by the wrong key; a linked record made twice by its own button and this one, by two people at once, or after a restore; a record of another company; an unseen record made or skipped in silence; part of a batch kept; a stage left at the same moment; an older runtime that ignores the key; bytes of an app without them.
