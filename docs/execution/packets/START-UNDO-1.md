# START-UNDO-1 — Undo everything one press made, while nothing has happened with it

Status: BUILDING
CI tier: pending full
Branch `packet/START-UNDO-1` from 610cd3762 (BATCH-274). Critical by content: stock and bookings, rights, company separation. PROOF-2-list row MAKE 11.
Two trades: a workshop (three work orders for the sections of a quote), a hire (the jobs and slips one start makes), a repair shop (a job for each fault).

## Looked first: what exists and is reused
- **What a press made** is stored twice already: `docgen_raised_records` (0160, 0274: source, button, press key) and `record_creation_occurrences` (0070, 0075: every record of one transaction, `writer_xid`, and the stage the pressed record moved from and to). Read together they name the press and ALL it made, its steps and followers (RECORD-FOLLOWS-1) included. No new list.
- **A button** (`declareDocumentGeneration`) has the page's Task, a review table worked out by the server, a yes bound to what was read, a receipt that answers a second press. The undo is one more thing such a button does (`takeBack`): no new kind of change.
- **Calling off** is each type's own action into a stage its design marks as called off (`isCalledOff`), or Discard of a waiting slip. A record called off makes room by itself (0308): the press works again, numbers are not reused.
- **One commit through ordinary doors**: `follows.together`/`asPart` and the locks of a list of steps (`lockFollows`).
- Missing: finding the press, asking what stands on each record, and doing all of it with one yes.

## What is new
**Stored:** `target: { kind: 'takeBack', pressOperationId, backOperationId? }`. A design without it keeps its bytes.
**What the owner reads:** *“Undo this start” on [Project] takes back what “[Make work orders]” made, while nothing has happened with it. Each [Work order] is called off by [Cancel]. The [Project] goes back by [Back to quote].* The last sentence only for an action that moved the record; there the owner names the action back.
**Which press:** the last one of that button on this record of which something still stands.
**Untouched** means: nobody changed or moved it since; no other record names it but those of the same press; no clock, work log, booking, stock movement, posting, paper, signature, message, approval, or record made from it. One already called off is said and left.
**The review** lists each record and what it holds. All untouched: one yes with a reason. Otherwise refused as a whole; each record is named with what stands on it. Read again under the locks at the yes, so of two people one is refused. What a person may not see is said in one neutral sentence, and nothing is undone.
**The reason** is kept in the history of the pressed record, with the records it took back.

## Doors and functions that change
- `document-generation-schema.ts`, `document-generation.ts` (check), `apply/document-generation.ts`, its form, `render.ts`; surface reader 240.
- `docgen-capability-executor.ts`: `previewTaskStep` and `execute` for the new kind (`press-taken-back.ts`); `SemanticOperationGateway.invoke`: the one commit around the ordinary doors.
- Migration 0327: `platform.press_made`, `platform.press_touched` (read only, trusted tenant and company), and `staff_member_closed_part`/`staff_part_waits` from 0325's text with one row each: closed in the real sign-in.

## Refused in Customize, in words
A button that makes a record on every press (no tie is stored); one that makes a built-in document or a bill; a made type with no plain action that calls it off from its first stage; an action whose other steps do more than make records (hand over, move, post, bill, clock): the undo could not take those back; an action without a way back.

## Questions
None. No permission is added: the undo takes the right of the press itself, and of each action that calls a record off.
