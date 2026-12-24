# JOB-RIGHT-1 — What was agreed stays, a second way in never skips the books, a type ends without its old work, and a job says what is still out

Status: STOP (design, being built)
CI tier: pending
Branch `packet/JOB-RIGHT-1` from `packet/BATCH-263` fe176fb12, with PROOF-1 and PAIRS-1 merged (tests and lists). Critical: money.

## Design
**Exists.** `locked` stages refuse edits of a record and its lines (BOOKED-STAGES-1) but not archive or restore; `guardMove` makes an action wait for a fact (`RECORD_FACTS`, 7 kinds) but Archive is no action; a link refuses the archive of what it names (`archiveBehavior: restrict`); a posting rule names one step. **Missing** is below. No block on an unmerged branch does any of it. No migration, permission, grant, ledger account or tax.

1. **What was agreed stays (MAKE 14).** New change kind `keepRecords`, rule `whileLinked`: "While the linked Job is Agreed or Closed, a Section that is Part of the job or Approved stays as it is." In that case every write but the record's own actions is refused in words: edit, archive, restore, another link, and adding, changing, filling, archiving or restoring its lines. A relink is judged by the old and by the new Job. The owner's own actions still work (an extra goes back to Waiting); the owner and the approver read by name which of them lead out of the kept stages. Refused when made: the first stage of either type.
   Decided in the one writer (`prepareMutationBody`), under the record's lock, with the linked record held `FOR SHARE NOWAIT`: Agree and Archive at one moment cannot both win. Trades: a builder's sections, a hirer's kits, a caterer's courses.
2. **A second action into the stage that posts: refused in words when it is made**, whichever is added last, the action or the posting. The rule: no record may reach the stage of a posting step without that step. A move back into it from a stage only posted records reach is allowed. Not posting twice over: the posting names one step, and which second step should post is the owner's to say. **An app that already has such an action** is not touched: recorded changes are applied again as accepted, the action still posts nothing, and only a change that adds another is refused.
3. **A labour type is no longer offered (MAKE 9).** `keepRecords`, rule `afterArchive`, on the type that ends, naming the links that may stay: archiving it is allowed while old records name it. Old lines keep the name, the link, and prices read through it, also when edited or restored; nobody can choose it for a new line (that refusal stands today). Restore is the undo. Not offered for a type that is booked, held, counted or posted by.
   Nothing in storage changes: the choice is on the Archive operation, so it can be added to a live app and rolled back. Trades: labour types, a school's courses, a hirer's rate classes.
4. **Nothing taken is still out / still unbilled (REPAIR S36).** Two more facts beside `partsTaken`: `partsBack` and `partsBilled`, refuse or warn, on the same form. The refusal and the review name the item, the quantity and its value at the line's price ("3 FILTER, CAD 54.00"), each only to a person who may read it. An app without the condition reads what it reads today.
5. **A total of a value that shows another type's numbers (MAKE 4, 8):** written down in the record; built only if small.

**Both ways of making it:** a Customize form, and the assistant's draft, with one sentence for the owner, the assistant and the approver.
**Older releases:** `keepRecords` and the two facts take operation readers from 215 on, so a lower runtime refuses the release instead of ignoring the rule. After a rollback the older release's rules hold; a type archived while in use stays archived and its lines stay readable.
**Untouched apps:** release digests before and after are equal; the new keys exist only where an owner added them.
**Red first, on PostgreSQL:** 10,000.00 stays 10,000.00 through every path; two people at once; the same press twice; another company's Job; undo; an older release and a rollback. One control for each claim.
