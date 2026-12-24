Verdict: REVISE
3f15f4dc009f3dad7a583f8e10e730c13e6a0750

# SIGNIN-KINDS-1, code review round 1 (Critical: access)

Read against `origin/packet/BATCH-263` = `088454c48`. By reading only: no test, control or database was run by me. Shipped closed, the packet changes nothing that opens a right, and its frame is sound (see "What holds"). Both blockers are about what the installer's command can open the day after.

## Blockers

### B1. The list goes by the NAME of a kind; three powers the owner ruled on separately sit inside kinds with another name
The lane saw this for two shapes (`workflowStart`, signature slot) and closed them in `closedShape` and `staff_member_opened`. The same test on every openable schema finds more.

**Closed by the owner's answer 4, yet openable by the command:**
- **Customer links.** `addDocumentTemplateRevision` and `retireDocumentTemplate` carry `retireCustomerLinks` (`patch.ts:798, 804`); `apply/document.ts:52-70` removes those links from the design. Example: open `retireDocumentTemplate` under Q2; a person sends it with two links named; a customer's published pages end. `declareCustomerLink` itself is on the never list.
- **Tax.** `declareDocumentGeneration` (`lines.taxCode`, `sources[].taxCode`) and `bindRatePlan` (`drafts.lines[].taxCode`, `billing-binding.ts`) choose the tax code of invoice lines. It is only accepted on a taxed invoice (`document-generation.ts:1365-1379`), and there it decides the tax. `declareDocumentTax` is on the never list.

**Answer 3 ("each only after its own full review") hidden in answer 2 kinds, so the command prints no warning:**
- `declareLifecycle.receiveStock` / `sendStockBack`: the move posts stock at cost (row 9).
- `extendLifecycle.stock`: which moves hold or release stock, where Take works (row 9).
- `addLinkedStep.madeBy`: the step issues an invoice or takes a slip from stock (`linked-step.ts`, `postsWhatItMakes`: "whether a list posts to the books or the stock"; rows 9 and 14).

**Fix.** Close these shapes by name in both walls, as the first two are: the answer 4 shapes always; the answer 3 shapes closed until their own review (simplest), or behind a named entry of their own. Then one test that walks the member schemas and fails when an openable kind has a field nobody classified, so the next hidden shape is asked about. Today's test classifies kinds only. The ready forms keep working: they pass by their matcher and `staff_form_set_member`, not by "opened".

### B2. `extendLifecycle`, opened as an everyday kind, takes the force out of an approval without the owner seat
Claim 5 guards only the member `requireApproval`. `extendLifecycle` adds an action between any two stages with its own new permission and no approval, and nothing compares it with an approved action (`apply/lifecycle.ts:154-345`). Its `stock.beforeApproval` also names the take steps and holds allowed BEFORE the approval (`line-stock-edit.ts:506-535`).
Worked example: "Hire" has an approval on "Release" (Draft to Out). The command opens `extendLifecycle` ("Stages", everyday, no warning). Sam has the design right, not the owner seat, and sends one action "Release now", Draft to Out. `staff_change_admitted` = true (opened); `staff_set_approvals_allowed` = true (it is not a set, and in a set the member is not `requireApproval`). A second person signs; from then on hires leave without the approval. The owner's row 4 says "only an owner loosens it".
The packet's Gap 3 names this and leaves it to a later review, but the command does not know that and opens it today.
**Fix.** Either keep `extendLifecycle` unopenable until it is settled, or in SQL (alone and in a set) ask the owner seat when the record type has an approval in the live design and the change adds an action or `beforeApproval`. One refused case, one accepted case, one control.

## Fix in the same round (not blocking alone)
- **S1. SQL lets a mixed set through.** `staff_change_admitted` asks each member "form kind OR opened". With `saveListView` opened, a set {`saveListView`, `declareOpenItemPosting`} or {.., `declareCustomerLink`} passes every SQL door; only the worker refuses it (`everyKindOpened`). Ask "all form kinds, or all opened": then the two walls agree on a change that holds two kinds. Today's empty-table answer stays the same.
- **S2. Who opened it is not recorded.** The row keeps the ruling, the time and the kind, not the login. Anyone with `STAFF_INSTALLER_DATABASE_URL` can run the command and type any 8 characters. Add the database login by default (`session_user`) and print it. The table is append-only, so this is cheapest before the merge. The runbook should say plainly that the ruling is typed, not verified.
- **S3. The record is not final.** Status BUILDING, `@@CONTROLS@@` and `@@GATES@@` still in the text, "older journeys still running". The base list was found by those journeys (five kinds were missing), so the full `owner-clicks-*` result is the proof of "empty means today" and must be in the record. "Until I say yes" is out of date: the owner answered.

## What holds (checked in the code)
- **Every kind is known.** The command's two lists together must equal `CUSTOMIZATION_PATCH_KINDS` (unit test); a new or unknown kind is refused by the command and closed in SQL while it has no row.
- **The kinds named in answer 4** are refused by the command, by a table constraint and by the SQL reader. The daily robot (answer 10) is not a change kind; nothing here touches it.
- **Empty is today.** The worker's four kinds are unchanged; a set needs a ready form's matcher or every member opened. The two replaced SQL functions are 0240's word for word plus the marked clauses (compared), and 0240 was their last version.
- **Two kinds in one change:** the worker refuses the set when one member is closed; a role is never a member; a role or an empty set is refused in SQL. Sharing sets are refused.
- **S2 replay:** server-made IDs removed, admitted again as the author, recorded, compared byte for byte; a hand-written ID is refused.
- **Owner seat inside a set** is asked at preparation, at review and at signing. A type the set makes itself is rightly exempt.
- **Closing again:** a draft stays but is refused when sent; a prepared review leaves Decisions; an approved change does not go live; a live release stays live. Opening again lets an approval that has not run out go live without a new signature.
- **One company only:** rows and readers are per company and environment, tested with another of each. No service login reads or writes the table; the ERP's reader needs a verified session.
- **Demo:** the go-live question finds a row only for a staff review; no demo path reads the list.
- All 15 own controls, and every entry in the ten older files that changed, have their original text exactly once at this commit. I did not run them.

## Small points
- Closing a kind while its storage change is prepared leaves the staged storage; it blocks other storage reviews until it is withdrawn or runs out (23 hours). Say so in the runbook.
- A go-live already past its check when `close-kinds` commits still completes. Acceptable; one line in the runbook.
- If a later version puts an opened kind on the never list, old rows break the table's CHECK on a restore. Keep the CHECK to the name's shape, or accept and note it.
- Signature boxes: the owner's row 22 (answer 2) includes them, the lane keeps them closed. Stricter than the answer, so safe; the orchestrator should know it is a choice, not the ruling.

## Join notes
- **Numbers.** KINDS, YES, CARE and KEY each bring a migration 0272. Renumber; eight of KINDS' own controls, nine older control files and its unit test name the file. The new test shards need repacking. Table count, snapshot and classified count are regenerated.
- **Any ready form in the batch that sends a new kind in a set** must add it to `staff_form_set_member`, or SQL refuses the form. Run all `owner-clicks-*` on the joined tree.
- **SIGNIN-PAGE-1** joined this commit while I was reading (`b3ad5b891`, "tests running"; looked at for the plug only, not reviewed). It fits: the page reads `staffOpenedKinds`, asks `everyKindOpened`, and keeps sets closed. Shapes closed in `closedShape` for B1 therefore reach the page by themselves. It must take the repaired KINDS commit; its own ACCEPT is for `b9cfb4fca`, so the join needs a look. An owner-seat rule for B2 lives in SQL, so the page needs a plain sentence for that refusal.
- **SIGNIN-KEY-1**: no shared function. Its "the assistant helped" mark stays on the `visualBuilder` channel, so opening a kind opens it for forms the assistant filled in too (answer 5 allows that). Its note changes the reviewed text, not the list.
- **SIGNIN-YES-1, SIGNIN-CARE-1**: neither reads the list nor redefines these functions. Only the number, snapshot and count clash.
- **COMPANY-RULES-1 slice 4**: replace `staff_kind_never_opened` and `STAFF_KINDS_NEVER_OPENED` without `saveLogicBlock`, and put its one shape in BOTH `staff_member_opened` and the worker's `closedShape`; Gap 5 names only the SQL side. Put the kind under "after its own review". It cannot be in a set (the set's schema excludes it).
