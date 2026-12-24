Verdict: REVISE
42a09ea5a70bfb821a87bebe8bc8df6a621e535b

Read against its base 28e63b0b0, reading only; nothing was run. Full tier. No later commit was on the branch.

**In short.** No figure, name or field was found that reaches a person who may not read it today: every value goes through the person's own registered read, and costs, agreed prices and what is worked out from them are already absent there. What fails is the truth of the list: four cases where it says something false or passes over a change. All four are small to fix.
"R" below is `packages/postgres-provider/src/record-changes-read.ts`.

## Blocking

**B1. "Something is left out" stands on every record that ever got a line, for everybody, the owner included.** R:234-238, with `change-history.ts`:92-96.
- A created line's document names all its links (`createChanges`, module-runtime-interpreter.ts:21392), also the one to its own record: `northstar.app.relation.custom_order_lines_parent`. `typeOf` leaves that link out of `fields`, so it is no known field; its name holds `.relation.`, so `hidden = true`.
- Example: Anna, with every right, adds the line "Rope, 2 at 7.00" to an order. The page says "Something is left out: a change of a field or a line that you may not see, or that this app no longer has." Nothing is. The same on an item that got an alias.
- Harm: the sentence this packet exists for means nothing on any document with lines, and a person really missing a cost cannot tell.
- Not seen because the test "a line added, changed and removed" compares only the cells, not the notes; the test without a line does compare them.
- Fix: know the parent link and pass over it. Test: after a line is added, changed and removed, a person with all rights reads `notes` equal to `[]`; one control.

**B2. A stock posting is told wrongly: a person's step reads "Not recorded", or as a stage that never existed.** R:154.
The posting service writes a field `state` in words of its own (`inventory-posting-service.ts`:12491-12502): `draft` to `posted`, and for a booked unit `reviewed` to `posted`. The reader takes `state` for the type's own stage.
- (a) *A unit that is stock and has stages*: "Fleet units" in `test/helpers/three-in-one-setup.ts`:242-268, stages Available / In repair, stock linked at :460. Ben hands the unit over. Its stage did not change. The page lists "After ...: Not recorded, State, 'a choice this app no longer has' to 'Available'" and "Ben, State, 'a choice this app no longer has' to 'a choice this app no longer has'"; and, if a stage was changed earlier, a third false row "Not recorded, Available to 'a choice this app no longer has'". Two or three false rows for each Hand over and Return; the Hand over itself is not named.
- (b) *A built-in goods receipt* (shipment and stock count: the same shape). They have no state machine but a choice field `goods_receipt_state`, so `state` is ignored. The action stored is the capability's ID, no operation, so `actionLabel` finds nothing and no row is made. The create document says Draft, the record now says Posted: the page reads "After 3 March 10:00, Not recorded, State, Draft to Posted". Ben posted it; his name and the time are in the change document of that very record, which the query fetches on purpose (R:474-475).
- This breaks claim 1's promise (who, when) and "complete from the first day for everything that goes through its actions". The limit in the record speaks of values that have **no** document; here there is one.
- Fix: take `state` as the stage only when both its values are stages (or map the built-in choice field); else tell the posting as an action, with words when the ID has no label. Tests: a fleet unit handed over and returned; a posted goods receipt. One control each.

**B3. A real change of a text is passed over in silence.** R:85-100, used at 264 and 294.
Two values that look like decimals are compared without trailing zeros, whatever the field is. A drawing revision (text) goes from "1.10" to "1.1", or an account code from "100.10" to "100.1": no row, no note, not even the action. The list claims never to pass over a change.
Fix: compare that way only for number, money and quantity fields (`HistoryField` must carry it); text by its bytes. Test: text "1.10" to "1.1" is a row, money "85.00" to "85.0" is none.

**B4. When a field becomes a calculated one, the changes people typed before disappear, with a false reason.** R:295-298 and 362-375.
"Worked out" is judged by today's release for every old document. Customize lets an owner turn a typed field into a calculated one (`apply/derived-value.ts`:135-160). Example: Anna types 85.00 to 90.00 on 3 March; on 10 March the owner makes Price "cost x 1.6". From then on Anna's row is gone and the page says "Values worked out from others changed with them and are not listed." Nothing worked it out; a person typed it. With (B1) and (B2) this is the case the brief names: "history of a field whose rule was changed since".
Fix: judge by the release that wrote the document (`release_id` is on it), or show the row when that cannot be known. Test: type, make it calculated, read.

## Not blocking, worth doing in the same round
1. **Speed, and a false sentence in the record** ("One read for each changed line on the page, 25 at most at first"). One edit of a header that recalculates its lines names every line in one document (`line.<id>.`, interpreter 8200). Up to 1,000 lines may stand on a record; R:554-571 then reads each through the gateway, four at a time, although worked-out values are not listed at all. At the 40 to 55 ms a read measured in COST-HIDDEN-1, 300 lines are some 3 to 4 seconds on each opening. Read only lines that will have a row, and put a ceiling on it.
2. **The index already existed.** 0097 made `trust_business_change_documents_record_revision_idx` on (tenant, environment, record_type, record_id, revision). The sentences in 0294 ("until now only the merges among them had an index") and in the record ("Missing: an index by record") are wrong, and every accepted change now writes one index more. Drop it, or say with a measurement why it is needed.
3. **Order.** `recorded_at` comes from two clocks: the database's for edits, the application's (cut to milliseconds) for postings. An edit at .1236 and a posting after it at .123 change places, and the walk back then invents "Not recorded" rows. For one record the document's `revision` is the better order wherever the writer counts the record's own revisions; check that for units.
4. A line whose own read is refused still has its values shown: `readable` comes from the first line alone and `now` just becomes null (R:460-461, 569-599). No case today; see READ-SCOPE-1. The read is already made: leave the line out and say so.
5. An action without a label is not told and not said to be missing: 161 of the 195 built-in operations have none. Claim 3 ("named by the action alone") holds only for labelled ones.
6. "No change is recorded." stands beside "Something is left out" when all changes are hidden: a contradiction.
7. "Automatic" also when a person approved the workflow's step (`approving_human_id` is not read). A customer who decided by a link reads "Name not known".
8. A merged record says "Archived", not that it was merged.
9. A link whose stored name is longer than 120 signs reads "a record you cannot open" though the person can open it (R:610 does not know the digests).
10. `record_change_people` checks the right in the company named, not that the documents given belong to that company; claim 4 reads as if it did. Only the runtime login can call it, with documents it has just read, so nothing leaks today. One more condition or a truer sentence.
11. The list also shows a field the company took off the page but left readable. That is the record's stated rule (claim 2), but an owner may not expect it: say it to the approver.

## Checked and found right
- Rights: a field withheld for a cost or an agreed price, a calculated one made from it, and a total, are absent from the answer and not only from the page (`withheldFieldIds`; the values carried along for the currency are filtered too). Links are named by the person's own read. Without the read of the record, or in another company, nothing is given, also no name.
- 0294: owner and grants as in 0290 and 0291, fixed search path, revoked from PUBLIC, one EXECUTE; tenant and environment from the trusted setting; no table grant. Row security covers both queries.
- A person without the cost right is told that something is left out, not which field, when or by whom. That tells no more than the page's own line, which names the withheld costs already.
- A field or choice gone after a rollback is left out and said, or read as "a choice this app no longer has". A removed person keeps the name as long as the staff account stands.
- Company B: the release, the prompt and the approver's text have unmoved digests; the three moved ones match the four added lines. The kind is closed in the real sign-in.

## Controls
All seven name a line that stands once and remove what they claim. Missing: one that goes red when "left out" is said although nothing is (B1), and those of B2 to B4. The guard in `g16-linked-reads-s2` checks where the text stands, not what it does; the control beside it is the real proof.

## For the owner
On a customer or an item shared by several companies, a colleague's name from company B is read by people of company A. The approver's text says "with the names of the people", not this. Recommended: yes, but say it.

## What the integrator must check
- **LOOKUP-KEEP-1.** (1) The two evidence fields must be in `withheldFieldIds` for a person without the cost right: they may appear neither as rows nor in `fromValues`/`toValues`. (2) Its rule can be taken off while evidence and values stay. The withholding must outlive the rule: the history shows **every** old value, not only the last one. (3) A value that was filled in is no `derivedFields` entry, so it is listed as if the person typed it; say "filled in from ...". (4) A selling price from cost: 32.00 to 48.00 with the cost hidden must say "left out" and give no evidence.
- **READ-SCOPE-1.** (1) `changeHistories` belongs on its closed list as "withheld when read", proved: hide a price from a role, change 85.00 to 90.00, neither number may come. (2) "Only own records" can make the lines of one record differ: item 4 above becomes blocking then. (3) `readableOf` always counts links as readable (R:426); that is right only while links cannot be hidden. (4) A figure stored before the hiding, and one worked out from the hidden field by an **earlier** rule, must go too: the withholding knows only the rules of the running release.
- **Numbers.** Migration 0294 to 0297. Shard 356 clashes with LOOKUP-KEEP-1 (356 to 359). Reader 219, the count 1998 in `expected-red-live-target`, `part-pairs.json`, the three pins and the numbered `files[n]` in `g16-linked-reads-s2` will all move. `history-names-ask-the-right` names the migration's file.

## Not verified
Nothing was run: B1 to B4 follow from the code, step by step; B1 and B3 were also checked with the two expressions alone. Full CI, a timing with hundreds of lines, the Customize form in a browser, and the design under the production database owner are not checked.
