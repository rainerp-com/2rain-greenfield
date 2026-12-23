# BILL-LINES-STAGE-1 — the owner says in which stages a record is billed, and a cancelled one is not

Status: BUILT (joined by batch 260; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51396513331
Branch `packet/BILL-LINES-STAGE-1` from `packet/BATCH-258`, its tip ac148fb0c merged at the start of review round 2. Money: Critical. No migration, reader rung, permission, grant, dependency or AI exception. Shards 265 and 266 are provisional.

## Start
**Exists.** A billing button carries a limit already (`gateStateIds`, `document-generation-schema.ts`): "Bill lines" (`docgen-bill.ts`) and "Bill clocked time" (`docgen-time.ts`) refuse outside it, and the approver reads it (`render.ts`). A lifecycle says what an end means: an action may be marked as cancelling the record, a stage as Success or Blocked.
**Missing.** No form and no assistant input set the limit for lines; for hours only "approved in these stages" did. With no limit both buttons billed a cancelled order. The page said nothing before the press, and Cancel did not say what lines were not billed.
**Slice.** The same limit on the forms for lines and hours, one rule for a design that says nothing, one sentence everywhere.

## Claims
1. **The owner chooses.** "Billed in these stages" on the Builder's New record with lines and Add to, on Customize's Bill lines and Bill clocked time, and as an input of the assistant. It is stored as the limit that existed: no new change kind, and any program that reads this release reads it. None ticked keeps the design's bytes.
2. **A design that says nothing** bills in every stage but a cancelled one, designs already live included. Cancelled is: no action leaves the stage, and it has the meaning Blocked or every action into it is marked as cancelling. Never its name. A finished end is billed as before.
3. **The base can tell, with one gap.** An end with neither mark cannot be told from a finished one, so it is billed as before; author and approver of a new button read that. The record page does not warn there: every design with an unmarked "Done" would carry the words.
4. **One sentence** (`billStop`, `packages/runtime/src/bill-stages.ts`) for page, Confirm and the press, which the assistant and a direct request share: "Job 1 is Cancelled: nothing more is billed. To bill what is still owed, type an invoice for its customer by hand." Where an action leads back: "bill it once it is Open or Closed. Press “Reopen” first."
5. **Cancel, and every other move**, says before Confirm what it makes impossible to bill. Lines no draft holds: "Not billed yet: CAD 10.00 before tax. After this “Bill lines” bills nothing more for this record." A draft of the record whose stored stages leave out the new one: "CAD 45.00 before tax is on a draft invoice without a number yet, not issued. Issue it first: after this it can never be issued", or, where an action leads back, "until this record is Open or Closed again". The advice says "and issue the invoice" when only that helps. Who may not read the invoices reads that there is a draft, without a figure; time is said without an amount. Nothing is said when nothing is lost.
6. **Billed at Cancel** is what is issued, or stands on a live draft as it was drafted (`billedNow`, `unbilled-lines-read.ts`, asking the press's own `suppliedLineStates`): not a line taken off, a removed draft, a voided invoice, or a line Issue refuses because its source changed.
7. **Issue asks what stands on the draft, button by button**: the stages stored with its own lines, as Issue compares them, and the button whose key they carry; never another button of the record. A part that can no longer be issued is named with the press that takes it off: "Task P is Closed: its time can no longer be billed by a button. Press “Bill time” on Task P to take it off this draft. To bill its time all the same, type an invoice for its customer by hand. The rest can then be issued." "This draft can no longer be issued" and the invoice by hand for all of it stand only where nothing would be left to issue, or no button takes the part off. A record cancelled after the draft was made is named ("Issue it only if the customer still owes it"). What was billed stays billed.
   **A refusal says first what stopped it**: the stage, as above; a line changed or taken off since ("Press “Bill lines” on Job V1 first, then issue this draft"); or a changed customer or currency. The words about a cancelled record are added after it.
8. **Two at once**: Cancel against Bill lines on two connections, both orders. Cancel first: nothing is drafted. Bill first: the draft stands and Cancel succeeds.
9. The approver reads where nothing is billed, and when a later change (a new end, a mark, a way back, a stage added after the choice) starts or stops billing; and that a last stage marked Blocked counts as cancelled, also for records already in it.

## For the release notes
A last stage marked **Blocked** ("Not repairable", "Failed") counts as cancelled **in designs already live**, from the first day and without an approval: “Bill lines” and “Bill clocked time” stop billing there, a fee or hours still owed included, and say so. To go on billing there, give the stage another meaning, add an action that leads on, or bill by hand.

## Decisions
- Approved time already names its stages, so it keeps its words; both choices together are refused.
- The button stays on the page in a stage that is not billed, with the sentence: its press is what takes changed lines off a draft.
- An end marked both Success and as cancelled counts as cancelled: refusing is loud, billing is not.
- `Issue` names a record and its stage only to a person who may open it; anybody else reads "A record this bills, which is not shown to you, ...".
- Whether a draft exists is asked for everybody, as ruled; its number and amounts under the person's own rights.

## Review rounds
**Round 1** (98531b003): claims 5, 6 and the first half of 7. **Round 2** (37f34647b), two sentences at Issue, each red first on the reviewed code: a draft with lines and time was called dead when only its time was lost; after a refusal for a line taken off, the page only spoke of the cancellation. The tests follow each sentence to its end: the press takes off one line, the 45.00 is issued once, nothing is billed twice. Also covered: a line a person typed (it can still be issued), stages that suit no two parts, a record lost on a collected draft ("Press “Collect” on this draft").
**Left:** "Bill time" warns at every ordinary Close beside approved time also when no hour was clocked or all are issued (no read here tells hours not billed). The warning before that Close still names the whole draft (CAD 105.00 "can never be issued"); its advice, "Issue it first", is right. An invoice whose customer or currency was changed by hand counts as billed at Cancel. From the 51st record of a draft on, a record reads "not shown to you". A person who may open a record but not see its stage reads the stage at Issue. `hasStageMeaning` for the approver does not leave out retired lists (no case found).

## Controls (`test/evidence/BILL-LINES-STAGE-1.expected-red.json`), 18
Round 2, red and restored on the final code: new bls-freed-draft-called-dead, bls-refusal-reason-hidden; run again because their code moved: bls-issue-cancelled-unnamed (re-pointed), bls-dead-draft-issue-untold, bls-issue-asks-every-button, bls-changed-source-counts-billed.
Red and restored in round 1, not run again: bls-cancelled-lines-billed, bls-cancelled-time-billed, bls-chosen-stages-ignored, bls-cancelled-meanwhile-billed, bls-cancel-unbilled-untold, bls-cancelled-guessed, bls-approver-untold, bls-decision-loses-stages, bls-dead-draft-untold, bls-removed-line-counts-billed, bls-amount-without-right, bls-changed-line-stays. `expected-red validate`: 5592 entries still name live text.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- PostgreSQL on the final code of round 2, passed/failed: bill-stages 17/0, owner-clicks-bill-stages 1/0, booked-stages-billing 7/0, time-billing 10/0, docgen-bill 21/0, record-invoiced 1/0. bill-stages installs one more record type now; its peak was not measured again (203 MB in the first round; it uses the larger volume).
- PostgreSQL in round 1, not run again: owner-clicks-add-boxes 1/0, staff-record-additions 1/0, priced-supply 4/0, builder-line-billing 4/0, time-billing-invoice-type 1/0, three-in-one-repair-billed 1/0, three-in-one-together 1/0, owner-clicks-sale 1/0, ready-to-bill 10/0.
- Unit in round 2: bill-stages 9/0, bill-stage-issue-words 4/0 (new), and the web surface contract file, all passed. The wider 1591 of round 1 were not run again.
- Architecture: 403 passed, 6 failed, the same six as before the round (real Docker, a lock deadline, two leases).
- Clean: typecheck, the production build's own configuration (`tsconfig.build.json`, without writing), eslint and prettier on touched files, `regen-shared --check`, `check:boundaries`, `check:app-release`, `check:demo-release`.

## Not verified
Full CI and GitHub's machines. Issue of a draft with collected records, stages that suit no two parts, and a changed customer or currency: their words are tested without a database, the read behind them is not. The assistant's own wording was not run against a model (none may be called); its input is tested to draft the form's bytes.

## Join notes
- **BILL-TAKEN-1 / RETURN-CREDIT-1**, silent when merged: (a) `docgen-bill.ts`, `if (stop?.ended)`: `covered.add(lineId)` must be `unitId`, a taken quantity that is no longer what is out (`row.quantity`) is moved too, and the taken words are used; (b) `sources()` in `unbilled-lines-read.ts` takes every button that is not `relation` for clocked time: ask `billKeyPrefix` for `taken` too, and in `billedNow` add its `$taken` prefix; (c) `billedNow` (`asDrafted`) must compare the quantity taken with what is still out, or goods that came back count as billed although Issue refuses them; (d) the ticked stages must reach the taken button in `withLineInvoice`, or every stage is billed; (e) `stoppedSources` says "its lines" for a taken button: right as it stands. `if (stop && (pending.length || stop.ended))` stands after the taken units are collected.
- **"Ready to bill"** (BILL-AT-CAP-1, joined on the base at the end of this lane) lists price rules only, with the stage limit of Generate charges; it shows neither lines nor hours, so nothing of this rule is said there. A list of lines or hours asks `billStop` for each row.
- **BOOKING-EDGES-1, GREEN-TAG-1**: `heldWarning` in `surface-runtime.ts` has four parts after the join, not three: keep all, with their conditions; it takes the operation, pass it on to `moveBillStopWarning`. At Issue `stoppedOfDraft` stands beside it.
- **INVOICE-WORDS-1**: `suppliedLineStates` needs `suppliedClaims` as its sixth argument in `asDrafted`: pass the real claims, or a draft whose words were corrected counts as not billed. The refusal that really stopped Issue speaks first: its "A billed line was taken off this invoice by hand ..." goes before this packet's words, which come first only when the stage is the reason. Its "Use “Bill lines” again to draft it as it is now" is untrue in a stage that is not billed: ask `billStop`.
- **ONE-DOOR-1** changes the state writer: run "Cancel and Bill lines at the same moment" again.

## Follow-ups
The stages of a live button cannot be changed (no billing button can be edited). A figure for time on Cancel. A move that also cancels a linked record, and the assistant's own confirmation, carry no warning (as BOOKED-STAGES-1 lists). A record type's plural name reads "This Orders is Draft".

## Test it yourself
1. As the owner: any location, Customize, New record with lines. Choose a customer link, a money field and "Plan outgoing stock · Take on confirmation"; under Customer invoice fill in the three fields and tick Open and Closed. Save, approve, wait for Live.
2. Make a record: it says when it is billed. Open it, press Cancel and read what is not billed yet; confirm, and read that nothing more is.
3. Or watch it (about two minutes each), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/owner-clicks-bill-stages.test.ts` and `test/postgres/bill-stages.test.ts`.
