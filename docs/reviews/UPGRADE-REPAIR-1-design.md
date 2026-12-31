# Read of the design of UPGRADE-REPAIR-1 at 0695bc5e34, by a reader who wrote none of it, 31 December 2026

ACCEPT WITH MUSTS

The core holds: the recorded chain stays whole, the answers stand in the upgrade's own row, the ID is made from the bytes, and approval is the ordinary one. Musts 1 to 3 belong to slice 1. Musts 4 to 11 come before slice 2 is built, and 4, 5, 7 and 8 change the page itself. Nothing was run; everything below was read at 0695bc5e34. "cs" = packages/postgres-provider/src/customization-service.ts, "ur" = packages/customization/src/upgrade-replay.ts, "st" = packages/compiler/src/storage.ts.

MUSTS

1. **A change drafted while an upgrade waits is recorded as made on the NEW base.**
   - cs:4622-4625 writes our new version's package version and base root (`#tip`), but the revision of the live base. Today the assertion makes the two equal; without it they differ.
   - Scenario: the company moves a box in a layout while the upgrade waits. At approval `#compileNext` (cs:8501-8509) sees another base root, and apply.ts:345-358 refuses every `addLayoutRevision` with "The recorded layout authoring parent is missing". Drafting again gives the same result, for ever.
   - At the next upgrade `#origins` (cs:8431-8448) takes the change for one made on the new base, so historical layouts and popups are not rebound (ur:1093, 1182, 1254). The signed terms show the wrong base (0301:704).
   - Cure: record package, version and root of the live release's own base. Test a layout, a board and a popup: draft while waiting, approve, go live, then upgrade.

2. **"Prepared again by itself" and "people are told" have nobody who does them.**
   - `prepareUpgrade` has one caller outside tests, the start of the composed runtime (composed-application-runtime.ts:724). The staff worker only stages rows that exist for the live release (cs:6340-6352, apps/api/src/staff-publisher.ts:166).
   - Scenario: the change goes live, so the source release is another. The old row no longer counts, and the refusal is looked up by source release (cs:2560-2575). Upgrade and message both disappear until somebody starts that path again.
   - Cure: name who prepares again and when, for example the worker's pass when live base and our version differ and neither row nor refusal exists for this live release. Derive "a new version is there" from that difference, not from a row.

3. **In the real sign-in a waiting upgrade blocks every change that needs storage.**
   - The worker stages the upgrade by itself. While its storage is PREPARED and not expired (0223:67-70; 23 hours, cs:5159), another change with storage gets ANOTHER_REVIEW_PENDING (0301:648-653).
   - Scenario: an upgrade that needs storage waits for approval; the company adds a field and cannot publish it. I suspect the worker stages again after the 23 hours, so this repeats.
   - Cure: a company's own requested change goes first. The worker releases the upgrade's unapproved storage (`#retireGeneration`, cs:5780, exists) and stages it again afterwards. Otherwise the first sentence of the page is not true and must say so.

4. **A choice or a stage cannot be put away, and moving the records on first does not help.**
   - A stage is a choice of the state field (normalize.ts, `derivedStateFieldDefinition`). Storage refuses any list that lost an option, whatever the records say (st:3371-3388, refused at st:2577-2591 as RETYPE_UNSUPPORTED). `enumOption` and `stateDefinition` have no `lifecycle` (schemas.ts:588-594, 801-812), so "put back as retired" cannot be written for them.
   - Scenario: the page says "7 records stand at Packed, move them on". They do, and the upgrade is still refused.
   - Cure: the choice or stage stays in the design and only what leads into it goes; or the kind says `cannot` and only "change to fit" is offered. Test with no records and with some.

5. **"No migration" collides with the unique pair of 0390:72-77** (source, base, candidate).
   - Two answer sets can give the same candidate, and so can the same answers after we reword a sentence, because the digest of the words is in the row.
   - Today's lookup by candidate (cs:1978-1983, 2007-2014) would hand back the row with the OTHER answers, and somebody approves answers nobody gave. Looked up by the new ID, the insert fails on the constraint. That surfaces as "could not be prepared, try again", every time (cs:1716-1730).
   - Cure: keep out of the row whatever changes with our wording (the words belong in the approved text). Where another answer set gives the same design, show that row's own answers and ask for a press on them. Only if that is not wanted: a migration, which must also change the join at 0301:701.

6. **A replacement ("change to fit") passes no check of a new change.**
   - Parser and applier are the lenient path for recorded changes. The other checks stand only in `#admitChange` (cs:4762-4950) and `#draft` (cs:4219-4369, 4488-4527): button rights, roles and ticks the author may not give, approver who cannot read, shares, former cost. Approval skips amounts and numbers for an upgrade (cs:6699-6712).
   - The same hole opens for leaving out "given by name only". Today only a holder of the permission may author that (`openedByName`, cs:4262 and 4516; rollback cs:7442; 0301:786-804 looks only at authors of `declarePermissionByName`).
   - Scenario: somebody without the right to see wages answers "leave it out", and every full role gets it.
   - Cure: a replacement goes through the same drafting checks against the new base; `openedByName(live, candidate)` is asked of whoever answers; approval of an answered upgrade repeats what it repeats for a change.

7. **The comparison misses cases where somebody gets more.** It looks at one change at a time, and only at what "stands in both and says less".
   - Leaving out a change that TOOK something off (a posting rule, a company rule, an approval, a workflow, part of an engine) brings it back. It stands in one design only.
   - Two answers that are harmless one by one can remove a check together, and so can a guard that goes as a dependent part.
   - A replacement with a higher limit, another approver or a wider role is not compared at all.
   - Cure: compare the live design with the result under ALL answers together, replacements and dependents included, in both directions: what is gone, what is new, what says something else. The per-change comparison may stay for the words.

8. **What is under way is counted, but the page does not say when.**
   - Scenario: nobody is on the clock when the answers are given; Ann clocks in before it goes live. Clocking out needs a live operation of the same block and record type (0398, `time_apply`, `own` branch). It is gone, so she gets `endpointUnavailable` and her clock runs on.
   - Cure: count while preparing, again at approval, and once more inside the go-live's own transaction. `time_apply` holds the pointer FOR SHARE, so a count after the pointer lock is exact. If it can only be done in the database, as 0247 and 0260 do, that is a migration, and the page must say so.

9. **Findings that exist only while preparing cannot be confirmed later.**
   - Whether a role is active reaches the replay only while preparing (cs:1938); `#reproduceUpgrade` (cs:7902-7945) does not pass it. The formula conflict and "buttons that go" (cs:1947-1969) stand outside the replay.
   - Scenario: an answer to such a finding. At approval the finding is not there, so either it can never be approved, or the role is active again and its narrowing is silently gone.
   - Cure: on making it again, apply answers by change, member and edit, not by finding. Ask what depends on the company's state again at approval, and refuse if it changed.

10. **`WHOLE_PACKAGE_FAILURE` is not only a fault of ours.**
   - It is also the code for an applier's plain refusal of ONE change without a branch of its own (ur:1028-1040; its place is dropped at ur:1370). "Buttons that go" uses it too (cs:1967-1969), which the company settles itself today.
   - Scenario: such a company reads "our fault", gets no answer, and stays on the old version. The order wants answers for every kind.
   - Cure: a refusal of one change keeps its place and can be answered; only what no single change causes is ours; "buttons that go" keeps its own sentence.

11. **"Retired, not required" does not compile for two sorts of must-field.**
   - A must-field added later to an existing type has a nullable column with `requiredAfterTightening` (st:866-880). A unique must-field has a business key. For both the relaxation is refused (st:3189-3223), which ends in RETYPE_UNSUPPORTED.
   - `addField` forbids unique plus must on an existing type (apply/field.ts:147); `fieldDefinition` allows it, so a new record type can probably have one (suspected).
   - Scenario: "Leave it out" on a must-field, the commonest case of all, can never be prepared.
   - Cure: change only `presence`, and only where the column is really NOT NULL; otherwise keep it as stored and prove that a retired field asks nothing of a new record. For a unique one say what happens. Test all three sorts.

SHOULDS
- Size: one change may be 64 KB (cs:9091) and so may the whole upgrade row (0121), which must hold all answers and replacements. Measure before the press and name the answer that does not fit.
- `superseded`, `pastReports` and `retiredRules` (ur, about 1060-1075) must be worked out on the chain as answered, or an older revision goes live unchecked.
- Readers of the live chain (cs:2675, 2719, 3426, 3461, 4073, 4751) must know the answers, or a left-out change is still shown as live.
- Search: segments only grow, so a record may still be found by a put-away text (search-profile.ts, about 104-140). Reports list fields without asking `lifecycle` (projections.ts, about 3855-3885; effect suspected).
- After a put-away, "there is already a field with this name" must say that it is a put-away one.
- Before answering opens in the sign-in: storage staged for earlier answers blocks the new ones (0223:367).
- Say whether answers that were live and then stepped back are taken again.
- Update ADR-0085 where it calls the correction an ordinary draft.

ASKED BY THE ORDER, NOT ANSWERED ON THE PAGE
- How many records have a value in what is put away.
- What the second of two people answering at once is told.
- The time for 60 changes, and that the release lock is held meanwhile.

CHECKED AND FOUND RIGHT
- The row cannot be updated or deleted (0032:47-57); the runtime may only read and insert. A further member in the payload passes the CHECK (0121).
- The approval names the row by foreign key (0035:38-42), and activation pins that ID, the pointer and the fence.
- Every TypeScript reader (approve, stage, activate, status, state, reproduce) goes through `parseUpgradeRecord`, so an ID check there covers all. SQL readers use only IDs and `patchIds`; the worker makes the upgrade again first.
- A version 8 UUID passes the patterns on this path. Existing rows (version 4, no answers) stay valid.
- Only `readyToDraft` (cs:3947) and `#draft` (cs:4111) ask `#assertCurrentBase`; approving and activating an ordinary change do not. `onlyKeepsActs` works as described.
- After a change goes live an old upgrade approval is void through the fence, and two starts are serialised by the release lock.
- Dropping a field is refused (st:2558-2572), so no stored value can be lost that way. A retired field keeps its column and leaves operation inputs and formulas.
- RULE ZERO: no kind, type or field is named; one statement per kind, forced by the type, fits the notes. I found no second way of approving.

NOT CHECKED
- Whether the compiler accepts a retired RECORD TYPE with its operations, links and lines. Prove this first in slice 2.
- Whether imports and the API leave a retired field out everywhere.
- The step back after a put-away (reverse storage transition).
- The claim that a waiting workflow can only be cancelled: ADR-0085 says so, I did not open the code. The same for whether a record goes on when its open approval step goes.
- Two prepared storage plans side by side in the demo.
- Any run, test or timing.
