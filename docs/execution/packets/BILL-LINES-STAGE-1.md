# BILL-LINES-STAGE-1 — the owner says in which stages a record is billed, and a cancelled one is not

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILL-LINES-STAGE-1` from `packet/BATCH-258`, its tip 41284b110 merged before the last gates. Money: Critical. No migration, reader rung, permission, grant, dependency or AI exception. Shards 265 and 266 are provisional.

## Start
**Exists.** A billing button carries a limit already (`gateStateIds`, `document-generation-schema.ts`): "Bill lines" (`docgen-bill.ts`) and "Bill clocked time" (`docgen-time.ts`) refuse outside it, and the approver reads it (`render.ts`). A lifecycle says what an end means: an action may be marked as cancelling the record, a stage as Success or Blocked.
**Missing.** No form and no assistant input set the limit for lines; for hours only "approved in these stages" did. With no limit both buttons billed a cancelled order. The page said nothing before the press, and Cancel did not say what lines were not billed.
**Slice.** The same limit on the forms for lines and hours, one rule for a design that says nothing, one sentence everywhere.

## Claims
1. **The owner chooses.** "Billed in these stages" on the Builder's New record with lines and Add to, on Customize's Bill lines and Bill clocked time, and as an input of the assistant. It is stored as the limit that existed: no new change kind, and any program that reads this release reads it. None ticked keeps the design's bytes.
2. **A design that says nothing** bills in every stage but a cancelled one, designs already live included. Cancelled is: no action leaves the stage, and it has the meaning Blocked or every action into it is marked as cancelling. Never its name. A finished end is billed as before.
3. **The base can tell, with one gap.** An end with neither mark cannot be told from a finished one, so it is billed as before; author and approver of a new button read that. The record page does not warn there: every design with an unmarked "Done" would carry the words.
4. **One sentence** (`billStop`, `packages/runtime/src/bill-stages.ts`) for page, Confirm and the press, which the assistant and a direct request share: "Job 1 is Cancelled: nothing more is billed. To bill what is still owed, type an invoice for its customer by hand." Where an action leads back: "bill it once it is Open or Closed. Press “Reopen” first."
5. **Cancel** says "Not billed yet: CAD 45.00 before tax. After this “Bill lines” bills nothing more for this record." The amount leaves out what is on a draft; who may not read the invoices reads no amount; time is said without an amount. Nothing is said when nothing is lost, or when an action leads back.
6. **What was billed stays billed.** A draft made before the cancellation stays and can be issued; Issue names the record first. Under stages the owner chose, Issue is refused outside them, as that limit always did, and now says which record and why. A line changed after it was drafted leaves a cancelled record's draft at the next press, which says so.
7. **Two at once**: Cancel against Bill lines on two connections, both orders. Cancel first: nothing is drafted. Bill first: the draft stands and Cancel succeeds.
8. The approver reads where nothing is billed, and when a later change (a new end, a mark, a way back, a stage added after the choice) starts or stops billing.

## Decisions
- Approved time already names its stages, so it keeps its words; both choices together are refused.
- The button stays on the page in a stage that is not billed, with the sentence: its press is what takes changed lines off a draft.
- An end marked both Success and as cancelled counts as cancelled: refusing is loud, billing is not.
- `Issue` names a record only to a person who may open it.

## Controls (`test/evidence/BILL-LINES-STAGE-1.expected-red.json`), 9 of 9 red and restored
bls-cancelled-lines-billed, bls-cancelled-time-billed, bls-chosen-stages-ignored, bls-cancelled-meanwhile-billed, bls-cancel-unbilled-untold, bls-issue-cancelled-unnamed, bls-cancelled-guessed, bls-approver-untold, bls-decision-loses-stages. `expected-red validate`: no older control lost its text.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, merged tree)
- PostgreSQL on the final tree, passed/failed: bill-stages 8/0 (new; pressed by a buyer, not the owner; 203 MB at its peak, so the larger volume), owner-clicks-bill-stages 1/0 (new; the clicked journey from a blank company, 198 s), time-billing 10/0, docgen-bill 21/0, booked-stages-billing 7/0, owner-clicks-add-boxes 1/0.
- PostgreSQL before the second merge of the base (938225d38), not run again: priced-supply 4/0, builder-line-billing 4/0, time-billing-invoice-type 1/0, staff-record-additions 1/0, three-in-one-repair-billed 1/0, three-in-one-together 1/0, owner-clicks-sale 1/0.
- Unit (all files), integration, agent, compiler and web contracts, also before that merge: 4845 passed, 3 failed. The three fail on the base alone too: a digest in `inventory-definition` (the same two values there) and two time budgets in `compiler/performance-budget`. On the final tree: bill-stages 9/0 (new), the Builder's contract tests, assistant parity and record-additions, 159/0 together.
- Architecture 403 passed, 6 failed: the same six as on earlier batches (real Docker, a lock deadline, two leases).
- Clean: typecheck, production build (`tsconfig.build.json`), eslint and prettier on touched files, `regen-shared --check`, `check:boundaries`, `check:app-release`, `check:demo-release`, `expected-red validate`.

## Not verified
Full CI and GitHub's machines. The assistant's own wording was not run against a model (none may be called); its input is tested to draft the form's bytes.

## Join notes
- **BILL-TAKEN-1**: its `taken` source runs through the same `stop` in `executeBill`, so the rule holds there without more code. To do at the join: pass the stages in `withLineInvoice`'s taken branch (`lineBillingMember` takes them as its third argument; that packet's third is `total`), and answer its open amount in `unbilled-lines-read.ts`, which says no amount for it until then.
- **"Ready to bill"** (BILL-AT-CAP-1, joined on the base at the end of this lane) lists price rules only, with the stage limit of Generate charges; it shows neither lines nor hours, so nothing of this rule is said there. A list of lines or hours asks `billStop` for each row.
- **BOOKING-EDGES-1, GREEN-TAG-1**: `heldWarning` in `surface-runtime.ts` has three parts now; keep all.
- **INVOICE-WORDS-1**: the general words of `openItem.lineSourceChanged` are unchanged; this packet only adds the record above them.

## Follow-ups
The stages of a live button cannot be changed (no billing button can be edited). A figure for time on Cancel. A move that also cancels a linked record, and the assistant's own confirmation, carry no warning (as BOOKED-STAGES-1 lists). A record type's plural name reads "This Orders is Draft".

## Test it yourself
1. As the owner: any location, Customize, New record with lines. Choose a customer link, a money field and "Plan outgoing stock · Take on confirmation"; under Customer invoice fill in the three fields and tick Open and Closed. Save, approve, wait for Live.
2. Make a record: it says when it is billed. Open it, press Cancel and read what is not billed yet; confirm, and read that nothing more is.
3. Or watch it (about two minutes each), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/owner-clicks-bill-stages.test.ts` and `test/postgres/bill-stages.test.ts`.
