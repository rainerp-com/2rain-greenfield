Verdict: REVISE
b57d65a1df3f770fae3fe444ef92315610fffc53

Design read: GO WITH CHANGES. Go on building; the publishing script knows only ACCEPT and REVISE on line 1.

Design read, by reading only, against packet/BATCH-263 (088454c48). I also looked at the first code, 40497c91d (names and rights only). (a) for bills is sound, go on. The once-store for created records and (b) need 1 to 5 settled before migration 0292 is written.

## The answers that hold
- **No second record of what was used.** Bills keep the supply rows and their key (record type, line table, invoice type, record, line). Two tables never share a key, and each press withdraws only rows found by its own prefix (docgen-bill.ts, `billKeyPrefix`). So one button cannot take the other's lines off, in any order, and a void frees only its own lines.
- **Whole and by what was taken on one table:** refused in Customize (document-generation.ts:1243) and by the database (0262, rule 4), in either order.
- **Another KIND of button to the same type** (a copy beside a bill) stays refused. 40497c91d does that; write it in the design.
- **All or none, zero refused, an unseen record said and never skipped in silence:** right. Nothing posts.

## Change before code final
1. **Two jobs for one phase (the main fault).** The design says the phase's own button and the project's press share one record of what was made. With the new `source_table` they do not. The project's press writes (phase, no table, job). A button on the phase that copies its lines writes and looks for (phase, its table, job), finds none, and makes a second job. The other way round the unique index does not stop it either. Rule: a row made by `perLinked` counts for EVERY button of that linked record to that type, and any live row there counts for `perLinked`. Hold it in the database, not only in the press's read.
2. **The index alone is no floor for rows without a table.** NULL and a table are different keys. Rows from before, and rows an older runtime writes after a rollback (it sends no table), would let the first button raise again; only the press's own read stands in the way. Put the check into `docgen_record_raised`, under the source's key: a row without a table refuses a new one of the same button (by `operation_id`), or of any button when that one is gone, and the same the other way round. The restore (`docgen_restore_raised`) needs the same rule: today it looks for one live row by record, line and type. Test: raise on the old release, go forward, press both buttons; raise by the second, roll back, press the first, go forward again; restore an archived one in each case.
3. **A phase button that may be pressed again and again writes no store row** (`once` is false, docgen-capability-executor.ts:451). Then only the link back shows that a job exists, and a new type may have no such link. Require the link back for `perLinked`, or have a repeatable button counted another way. Say which.
4. **One line on two bills through two invoice TYPES.** Customize refuses a second whole-line button only for the same invoice type (document-generation.ts, "A2: one bill generation per (line table, invoice type)"), and the key names the invoice type. So a table billed whole onto "Invoice" and onto "Progress invoice" is billed twice, and nothing refuses. It is so today, but the brief's sentence is "each source line once, whatever the order". Do not change designs that are live: refuse it for the change being saved, and let the press name the other live claim (`open_item_supplied_by_source`, as `otherBill` does for taken lines). If you leave it, list it as open and do not claim it.
5. **The limit of 50 must count what will be MADE.** 60 phases of which 55 have a job: the press makes 5. Counted over all linked records it would refuse for ever. Give the reading its own bound (FACTS-1 uses 500) and words. Note that `perLine` stops at 25 and leaves the rest for the next press (`DOCGEN_PER_LINE_CAP`); this one must refuse instead, so its batch is not "as `perLine`". Measure 50 creations with lines against the statement and time limits.

## Smaller
6. **The same press sent again.** A replay finds the made records by the pressed record and the request key (docgen-capability-executor.ts:~690). Here the rows stand under the linked records, so it would answer "Raised 0". Read them by request key over the linked records, also after a phase left the stage. Test it.
7. **Races.** Right as designed: once keys in ID order, then rows `FOR SHARE`, then read again. Add: the project's own key first, the linked ones after, everywhere. Two projects cannot meet, but the phase's own button and the project's press can: test both orders, one job each time. A phase added during the press is simply not in it; say so.
8. **Two bill buttons pressed in the same instant.** Their locks are different, since the key names the table. Both may find no open draft and make one each. Nothing is billed twice, but the customer gets two drafts. Take one lock per record and invoice type before looking for the draft, or list it. Exact test: 3 x 90.00 = 270.00 and 40.00 + 15.50 = 55.50, together 325.50, on one draft or on two.
9. **"May not see."** The sentence counts records and nothing else: no name, no stage, no company. If a record of another company is in the same count, never say why. Decide what happens when the person sees 4 of 5: the brief wants the 4 made and "1 more you may not see"; the design makes nothing only when the whole TYPE is hidden. Write both cases.
10. **A due-again rule behind the phase's own button** refuses while the last job is open (`openFollowUp`). The project's press would walk past it. Ask it for each linked record, or refuse that design in words.
11. **An older runtime** refuses `perLinked` by reader 199: right. For (a) no reader is asked. State why an older runtime may serve two buttons: bills are safe by their key; for created records only with change 2.

## Beside EVERY-LINKED-1
Its shares give bill rows a new key and its "billed so far" reads claims. Agree on two things: both sum by SOURCE LINE over all buttons, and a table billed in shares counts as billed for the "same table" refusal here. Both packets change `docgen-bill.ts` and the binder: join this one first (names only for bills), the shares after it. A press on a record with a share button and a cost button must leave both on one draft.

## Not verified
Nothing was run. Of the code only 40497c91d was read, in parts.
