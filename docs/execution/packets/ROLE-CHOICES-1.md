# ROLE-CHOICES-1 — A company ticks, for each of its own roles, what that role may see and do with shared lists, stock, files and report figures

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/ROLE-CHOICES-1` from `origin/main` 28e63b0b0. Critical: rights. Migration 0294 and operation reader 219 on this branch; the join gives both their numbers. Design read by `claude/review-ROLE-CHOICES-1`: ACCEPT, D1 to D7; full review round 1: REVISE, B1 to B3 and the smaller points; each answered below; round 2: ACCEPT, with R1 and R2, both done. The owner's yes of 24 December: each company decides for itself, off until chosen, read in words by the approver.

## Missing, slice
- **Missing:** a role could not read a shared customer, item or location; a costed take asks for seven reads of receipts, orders and bills; file and report field rights could be given to no role, report field rights not even to the owner.
- **Slice:** one closed list of ticks on the role (`choices`), in the existing role form, its reviewed change, its text for the approver and the drafter.

## The ticks
| Tick | Opens | Never opens |
|---|---|---|
| Customers and suppliers (contacts) | contacts whole, with roles and addresses, credit limit and hold | fields and links the company added, files, what they owe |
| Items | items whole, with aliases | the standard costs, whatever else the person may read |
| Locations | locations whole | the same |
| Takes stock without seeing its cost | the Take and Put back that the role already names | the cost; without the button's own right it gives nothing, and says so |
| Opens files | files people added to records of its company the role may read; that a customer link was sent and used | files of shared records; a PDF made here, signed or not; its signer, unless the role may see that contact; voiding |
| Adds files | upload and attach on those types | making a PDF; needs "opens files" |
| Report figures | the field rights of every field the role may read, and each report over a list it has the view right for | export; costs; a report over a list only a tick shows |

## Built
1. **Rights in the version.** `staff_choice_grants` turns ticks into ordinary grants, `staff_role_catalog` adds them. A role without ticks keeps its version byte for byte. Each shared type has a right of its own, because the database keeps one resource for a right of a role.
2. **Shared lists.** The policy still answers DENY and adds "this shared record may be seen". Only the query gateway knows it; what the tick does not show leaves the query before anything is read, so it cannot be searched, sorted, filtered or summed. Where an item's page asks for a company the person cannot name, the record is shown on a page of its own.
3. **Stock.** `inventory_valued_route` (who may READ a cost) is unchanged: the slip, the value page, a merge and a finish ask it. A second function, who may PRESS, is asked by the calculation of a take or put back and by the kernel that books it. The page gets no amount, no "zero", no coverage, and a digest made of nothing an amount could be tried against.
4. **Figures.** The owner seat gets the report rights at go-live, add-only. A report that groups by a linked customer shows the names to who has that tick.
5. **Who may tick:** the owner, or a person who holds in ONE company all that the role names and its ticks bring: asked at draft, request, signing and go-live.
6. **Closed in the real sign-in:** the form, the worker and the database wait for the row `roleChoices`, written only by `staff open-kinds` with a ruling.

## The reader's points
- **D1** the name everywhere; a contact of another tenant is not found by list, search, picker, address, count or page (`role-choices`).
- **D2** no right that exists today carries one own field on a page (the report and the customer-link field rights mean something else), so own fields stay closed; the form names them. First follow-up.
- **D3** Customize names who still holds the older version and links to Decisions.
- **D4** a missing or not final cost refuses such a person in one fixed sentence; every other refusal of the calculation loses its words too, but for three that name no figure. Slip and print were read in the journey.
- **D5** tested; the form and the approver's text say it, and that putting back needs its own button and the right to view returns. **D6** tested with the change of rights open while the press waits: the press fails, nothing moves. **D7** said in the tick's sentence.

## Round 2: the full review
- **B1** `document_sources_held` asks the read of every source a paper was made from, by the design it was made with, so a later design closes no old paper to the owner. Asked by the bundle and by the lines of the Signatures section, for earlier signatures too: file, name, signer and time (`contract-signatures`, new subtest: record read, lines not; then lines read; the owner before and after a design change).
- **B2** the texts say it: a PDF made here cannot be made or opened by a role yet. The refusal is said in words (`COMPANY_NAME_NOT_READ`). When a paper was signed is shown with the links sent to customers, and who signed it only to who may see that contact (R2). **Question for the owner:** may a role read the name of its own company, so that it can make and open the PDF of a record it reads whole? Not built.
- **B3** a second closed list, `sharedRecordRelationIds`: a link the company added is refused in a list (column, sort, scope, from the other end), cut from a record, left out of the page, not followed by a report, and named in the form and the approver's text (`role-choices-links`).
- **Found by clicking:** the approver's list took over 17 seconds once somebody held a role (the ticks were worked out again for every right held); now once, 136 ms, and `role-choices-role` holds it under 2.5 s.
- **Smaller:** a list tick says that a stock button the role may press works with the list too (receive and send back included). A failing `staff_role_waiting` leaves the form as it is; 200 names are followed by "and more people". A company that never ticked a box reads nothing about them while they are closed, and no "newer version" note. The box of figures says that the role is given again after each new field or report. The files test names the exact refusal, with a location too. Five controls more.

## Roles that live today
Nothing changes for any of them, tested byte for byte. "All rights" (Admin) cannot carry a tick and keeps what it has; the form says that who needs one gets a role of chosen rights. A tick given works from the moment the role is given again; a tick taken off is lost at the go-live, also on an open page.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, Chromium of the machine)
- **On the last code and tests (89f3d5f9e):** typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` (6831 entries): clean. `role-choices` green, `-stock` 10/10, `-files` 8/8, `-links` 7/7, `-figures` 4/4, `-role` 1/1 (its control's restored run); unit `role-choices` 6/6; `expected-red-live-target` 13/13. By clicking: `owner-clicks-role-clerk` (a hire from beginning to end, no cost), `-technician` (take, put back, item, print, boxes taken away while a press waits), `-boxes` (the owner ticks, gives, takes off; no item cost reaches the clerk): 3/3.
- `contract-signatures` 28/28 on the code before R2's sentence. `signed-move` 10/10 on the final code; `signature-slot-consent-floor` green in the restored runs of its two controls.
- Before the code of round 2 was final: 10 unit files 186/186 with coverage recursion and part pairs, `company-rule` 18/18, `ai-builder-parity` green. Neighbours, 28 PostgreSQL files green: migrations (10/10 on a byte-sorting cluster, as GitHub's), shared names (3), owner seat (3), engine grants, published assignment (3), holders, review requests, finished goods closed, document stock (5), line stock, take quantity, stock account set-up, attachments, reports (2), customer credit, party, proof-hire staff.
- Architecture, all files, on the last commit: 423 passed, 6 red. The six need Docker or a user who is not root (the matrix guard, lock and lease), as before.

## Controls (`test/evidence/ROLE-CHOICES-1.expected-red.json`)
The 16 of round 1, run again on the final code, red and restored: the closed list without costs; hidden fields leave the query; what a customer owes is cut; one company's rights are not added to another's; the wait in SQL and in the worker; "all rights" takes none; a take needs its tick, in its company; the review without a figure; a digest that tells nothing; a missing cost refused; files and figures only over what the role reads; one right for each type; the approver reads it.
Five came with round 2: `paper-asks-every-source`, `own-link-refused`, `reading-is-not-pressing`, `figures-of-the-seat-alone`, `taken-off-at-go-live`, each after `role-choices-`; all five red and restored on the final code with the repository's runner. `reading-is-not-pressing` first proved nothing: its replacement held `$$`, of which the runner makes one `$`, so the migration did not parse. It is written right now; BATCH-270 must take it from here (`removed-counts-nowhere` of CLOCK-FIX-1 likewise).
**Older controls that follow restated text, 44.** 42 point at this packet's migration, in APPROVAL-FORM-2 (2), BATCH-268, BUILDER-ISSUE-BOOKS-1 (2), BUILDER-PENDING-1, BUILDER-REVIEW-1 (2), DOC-GRANTS-1 (2), LABOUR-COST-1, OWNER-SEAT-1 and -2, RETURN-PART-1, ROLE-PUBLISH-SIGNED-1 (4), SHARED-NAMES-1 (3), SIGN-SLOT-CUSTOMIZE-S2 and -S3, SIGNIN-KINDS-1 (2), STAFF-APPROVAL-MERGE-1 (2), STAFF-DRAFTS-1 (3), STOCK-ACCOUNT-SETUP-1, STOCK-BOOKS-CARRY-2 (`not-enabled-tells-everyone`, with its new words), UNIT-STOCK-1 (2) and -2 (4), X9-RECEIVE-BOOKS-1 (3), X9-S2-RETURN; two follow changed code (`rb3a-live-epoch`, `role-draft-delegation-check-removed`). All 44 ran here with the repository's runner, one by one, red and restored, on 6bd852e30, 0c126ab4b and e5a6288fa (from the first to the last commit no product code changed).

## For the integrator
- **`staff_part_waits`:** main's 0295 (BATCH-269) restates it. Take THAT text and add only the row `roleChoices`; the text here is 0293's and would reopen what it closes. Compare every restated function again with the then-last text.
- **Reader 219 is taken:** `ROLE_CHOICES_OPERATION_READER` gets its number at the join.
- `staff-review-kinds.ts`: keep both sides (`partsHeld` and 269's two clauses in `onNoForm`). READ-SCOPE-1: `rolesIn` takes `granted`, never the rows with ticks; `hidden` is the union with `notShownFields`; `linkShown` stands after its refusal. LOOKUP-KEEP-1: totals in `answeredFields` stay; a starting value read with a tick alone gives shown fields only. The renumbering moves the file in every re-pointed control, the snapshot, the pairs and the pins.
- READ-SCOPE-1 is in the query gateway too. This packet's part there: `showsSharedRecord` and the few lines that ask it, `previewSharedRecord`, and `linkShown` in `authorizeReportBody`.
- Part list: `role.ticks` goes with every part in both orders; no refusal, no answer taken away. Shards are provisional; packing moved four older files (header line only).
- Pins: two digests of `company-rule-pins.json` moved, both of the drafter; new is only the optional `choices` list of a staff role and its sentence. The pinned rights of the owner seat gain one right to read figures for each field, nothing else.

## Listed, not built
- First: one own field of a shared list, opened by name beside its tick (needs a right per field).
- Files of shared records; report export; ticks on "all rights" roles. The review of giving a role lists its rights by their IDs, as before; a role with report figures makes that list long.
- A field a later release adds to a shared type starts hidden; a unit test asks about it.

## Not verified
- The whole matrix (rides the batch), real mail and real models. Saving a role with boxes in the ready-installed three-in-one world: there the technician's role is installed with its boxes, and the clicking of boxes is proved from a blank company.
- `check:reachability` and `check:language-coverage` need a full run's token; the recursion test of the second is green.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" roleChoices`. As the owner: Customize, "Staff role", type a role's name, tick its permissions and "Sees customers and suppliers (contacts), the whole record"; read the preview, save, send, approve on Decisions.
2. Customize now says who holds the older version. Give the role again on Decisions. That person opens a customer whole, and an item without its standard cost.
3. Tick "Takes stock … without seeing what it cost" for a technician: their Take says "Recorded, not shown to you"; yours shows the amount.
4. Or run (about 5 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-role-technician.test.ts`.
