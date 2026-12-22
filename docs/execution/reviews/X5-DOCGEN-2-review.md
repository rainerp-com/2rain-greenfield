VERDICT: FIX (3 numbered production items: 1 and 2 are money, 3 is the N2 claim; plus one merge-gate check). No STOP finding.

Reviewed: origin/packet/X5-DOCGEN-2 at 5f9cf425b against origin/main 931bf9158 (the merge base is main's tip).
Read-only, by code reading. Nothing was run: no pnpm, no PostgreSQL, no controls. CI was not waited for.
Read in full: migration 0138, docgen-bill.ts, docgen-invoiced-guard.ts, every production diff, the controls
manifest, the PostgreSQL bill test from :380, the packet record, design sections 2.1, 3, 3.1, 4-7, 9.1.
Read as a diff only: ci.yml, package.json, run-matrix.sh, the five test/architecture files, the slice-1
controls file, reachability-producers.ts. All mechanical (shard 78, CLASSIFIED 681, 76 and 77 reserved as
gaps, docgen1-bill-accepted retired); no gate loosened.
Not read: test/helpers/docgen-fixture.ts, test/unit/docgen-customize.test.ts,
test/unit/rental-customize-discovery.test.ts, test/postgres/docgen-bill.test.ts:1-379, and
test/unit/docgen-bill-customize.test.ts beyond its case names and the currency cases.

====================================================================
PRODUCTION ITEMS
====================================================================

1. MONEY (tax): a tax code read from the source HEADER is neither fenced nor reviewed.
   Where: packages/canonical-model/src/document-generation.ts:594-596 (the binder accepts taxCode.fieldId on
   the line OR on the source header); packages/postgres-provider/src/docgen-bill.ts:280-282 and :521 (the
   press reads it from the header); packages/canonical-model/src/document-generation.ts:733-747
   (billFenceKeys: customer, currency, $company, header earned day, declared extras; no tax field).
   billDeclarationDigest covers the declaration, not the stored value. The row's source is the line only,
   and a header edit does not move a line revision. So nothing sees the change: not the press review
   (docgen-bill.ts:452-460), not the issue fence. The design's fence list (section 2.1) does not name it
   and neither design review rules on it; the header tax source is the packet's own addition.
   Scenario: Work order RP-4 keeps "Tax code" on its header = TEST-GST. Press: Hose 85.00 drafted with
   TEST-GST. The office corrects the header to an exempt code. Press again: "Nothing new to bill on RP-4."
   Issue succeeds at 89.25: Cr GST 4.25 that the work order says is not owed. The other way round (exempt
   corrected to TEST-GST) issues at 85.00 and under-collects 4.25.
   Fix: add the header tax field to billFenceKeys when it resolves on the header (5 fixed + 4 declared = 9,
   inside the 12 cap). Add a D18 case and a control for it.
   Not affected: a tax code field on the LINE (the line revision fences it), and a literal code (the digest).

2. MONEY (currency): a fixed-currency amount can be billed in a stored header currency.
   Where: packages/canonical-model/src/document-generation.ts:542-553. The binder refuses (a) a literal
   code that differs from a fixed amount currency and (b) a stored-currency amount billed through anything
   but its own currency field. It does not refuse (c) an amount whose currency is FIXED (a money field, or
   an exact decimal declared in CAD) with bill.currency = { fieldId }.
   Scenario: Lines.Amount is declared in CAD. The designer picks the work order's "Currency" field as the
   bill currency. RP-4 for a US customer holds USD. Press: Hose 85.00 (CAD) becomes an invoice line of
   85.00 on a USD invoice; issue posts Dr receivable 85.00 USD. No refusal anywhere: the press takes the
   header value (docgen-bill.ts:469-472) and writeSuppliedDraft writes it as given.
   Fix: when amountCurrencyOf.kind === 'fixed', require 'code' in bill.currency with the same code.
   The D11 unit list (test/unit/docgen-bill-customize.test.ts:231-233) covers only the direction that
   already refuses. Slice 1's confirm note N5 (X5-DOCGEN-1-confirm.md:113) is about copied fields in Raise
   being stricter than needed; it does not cover the bill currency.

3. N2 (withdrawals always committed) does not hold for a tax code outside the catalog grammar.
   Where: docgen-bill.ts:515-525 checks only blank. A tax code field is free text (binder :597). A value
   that fails TAX_CODE_PATTERN (/^[A-Z0-9][A-Z0-9_-]{0,31}$/) throws openItem.supplyTaxCodeMissing inside
   writeSuppliedDraft (open-item-capability-executor.ts:2131-2132, reached from docgen-bill.ts:574). The
   whole press rolls back, its withdrawals with it, and the person gets a core code, not a sentence
   naming the line.
   Scenario: Hose (already drafted) is edited to 95.00 and Labour's tax code is typed "gst 5%". Press: fails
   as a whole; Hose's stale 85.00 line stays on the draft. No wrong posting follows (issue still refuses on
   Hose's revision), but claim 3 is false for this input and the invoice is stranded until the code is fixed.
   Fix: test the pattern in the press and push a named refusal, as for a blank code.

MERGE GATE (check, not a code defect): migration 0138 has no schema snapshot in the diff.
   db/schema.snapshot.json has 0 mentions of consume_once, header_fence, open_item_supplied_fences or
   open_item_line_invoiced; test/postgres/fresh-tenant-full-replay-schema.snapshot.json is unchanged too.
   The 0136 and 0137 packets carried db/schema.snapshot.json themselves, and scripts/preflight.mjs:80-87
   names this case. scripts/remerge-packet.sh:182-204 regenerates both files at re-merge when the packet
   changes db/migrations, so this is closed if the merge goes through that script. Whether the running CI
   is red on it: not verified.

====================================================================
CHECKED AND FOUND SOUND (so nobody re-reads them)
====================================================================

Billed once. The index is (tenant, environment, company, supplier, supply_key) WHERE released_at IS NULL AND
consume_once: draft and issued rows both count. Two concurrent presses serialize on the advisory key, taken
before any row lock (docgen-bill.ts:320-332); a bypass hits the index and the whole press rolls back
(supplyDuplicate). Press after void: void releases every row of the item (0082:150-152), the reader drops
released rows (docgen-bill.ts:384), the line is new. Re-press after a withdrawn stale row: the release
UPDATE runs before the INSERT inside one open_item_supply_lines call, so the index never sees two live
rows. An issued row is only ever named (docgen-bill.ts:423-431), never withdrawn or re-drafted; the core
would refuse the withdrawal anyway (issued_at IS NULL in the UPDATE, count compared).

Press against a concurrent Issue of the same draft: the press holds the draft FOR SHARE and re-checks its
state (supplyTargetChanged); a withdrawal of a row issued meanwhile fails the count and rolls back.

Amounts. cents() is exact for scale <= 2 and refuses anything else; the binder refuses scale > 2 and an
invoice scale < 2; the write is cents * 10^(scale-2). Zero and blank are skipped and named, negative
refuses, "-0.00" is zero. Tax arithmetic in the cases is right: 220.00 -> 231.00, 265.00 -> 278.25,
135.00 -> 141.75, 85.00 -> 89.25. X5 adds no posting family; the legs are the core's.

Issue fence. Every header_fence cell and the hold are compared, each source read FOR SHARE to commit
(open-item-capability-executor.ts:1506-1563); an archived or missing source refuses; blank compares as
null on both sides. Billing rows carry '[]' and no hold, so Billing's issue is unchanged.

Lock order, source side. Press: advisory key -> draft header FOR SHARE -> source lines FOR SHARE (by
record_id) -> source header FOR SHARE. Issue: invoice header -> source lines FOR SHARE -> source header
FOR SHARE. A source line write: its own row FOR NO KEY UPDATE, then the parent FOR SHARE. PARTS draft:
host FOR UPDATE, reads lines without a lock and writes only slip rows (line-stock-draft.ts:242-245,
:373); its guard takes the host only (line-stock-guard.ts:298-303). On the source side no path takes a
header row lock and then waits on a line row, so I found no cycle.
Lock order, invoice side (not new): writeSuppliedDraft holds the draft header FOR SHARE (:2209-2212) and
then archives withdrawn invoice lines (:2225). A hand edit of one of those invoice lines locks the line
and then, on a totalled invoice, its header. That is a possible deadlock; one side is aborted and retries,
no wrong money. Billing's Generate has the same shape through the same function. Not verified further.

lines.lock in the write's transaction. requireNotInvoiced sits in prepareMutationOnClient
(module-runtime-interpreter.ts:4220), the only call site, beside the line-stock guard. For a
company-owned line the write has already locked the row FOR NO KEY UPDATE (readRecordCompany, :2579, same
client) before the guard reads, and Issue holds the same row FOR SHARE, so the two serialize: whichever
commits second sees the other. By grep only, not read path by path: that the API, the assistant, Raise and
imports all reach that function, and that no other code writes a tenant line row (the other files with
direct UPDATEs are first-party stock, purchasing and fulfilment; PARTS writes slips, not host lines).

Migration. Additive: consume_once and header_fence are NOT NULL with defaults, hold and declaration_digest
are nullable. Both replaced functions were compared with their last definitions (0093:102-139): nothing
dropped, only the new columns added. New readers are SECURITY DEFINER, pinned search_path, tenant-scoped,
revoked from PUBLIC, granted to the runtime roles; the table keeps its forced RLS from 0082.
relaxDraftedDocumentFields is a verbatim move; bindRatePlan calls it with the same two IDs (W4).

Company and grant. The company is the source's stored company; the header read filters on it; the invoice
is written in it; a dedicated grant copied from the invoice create grant; read-back on the source. That
the customer link is same-company rests on the interpreter's relation-target check at the source's own
write (seen by grep at :6066-6125, not read); the press itself never reads the customer row.

Controls and 42P18 (by reading the manifest, not run): ten of the eleven mutate TypeScript and one turns
CREATE UNIQUE INDEX into CREATE INDEX. None removes a bound SQL parameter, so none can go red on 42P18.

Form and drafter parity. The diff has no form or drafter change; the record owes the drafter to slice 4.
BILL_NOT_YET (apply/document-generation.ts:51) is now referenced nowhere although its comment says it is
kept for the drafter's refusal list. Whether the drafter still refuses bill by name: not verified.

====================================================================
CONTROL AND TEST GAPS
====================================================================

a. No PostgreSQL case for: two concurrent presses; press after void; a negative amount; the customer-link
   fence cell (the design's D18 "customer changed: issue refuses" was replaced by the currency case); the
   $company cell. docgen2-header-fence-skipped is killed by currency and PO number only.
b. notOnInvoice has no test and no control. Archive of an issued line has no test (only update).
   docgen2-invoiced-unbound mutates the issued branch only.
c. The posting assertion (test/postgres/docgen-bill.test.ts:469-478) uses some() per leg: an extra or
   duplicated leg passes. Assert the whole leg set (deepEqual) so claim 6 means "exactly these four".
d. humanRequired is written only by Customize apply (apply/document-generation.ts:130-133). The shared
   binder (operationProblem, document-generation.ts:417-438) and the executor do not require it, so a
   compiled package could declare a bill with confirmation none. No Customize member changes it today;
   one binder clause would close it. The control (confirmation-none) proves the apply line only.
e. The controls were not re-run after the renumber (the record says they timed out locally). Confirm in
   the evidence run that the consume-once control, which now edits 0138, is red for its declared reason.
f. Owed items in the record stand (D16 on PostgreSQL; the lock composed with lineStock on one table, which
   design 9.1 says slice 2 proves).

====================================================================
FOR A RULING (not a fix to merge)
====================================================================

- notOnInvoice cannot be lifted the way its sentence says. The guard follows the design's definition
  (3.1: "no unreleased row"). But a person who archives the invoice line by hand does not release the
  supplied row, so docgen-invoiced-guard.ts:89-93 still refuses; the next press sees the archived invoice
  line as stale (docgen-bill.ts:457), withdraws and re-drafts at the same revision, and the line is locked
  again. The only way out is to move the source outside its hold states, press, edit, move back, press.
  "remove it from that invoice before changing it" is the packet's own sentence and does not work. Either
  the sentence changes or the guard skips a draft row whose invoice line is archived.
- The record's decision "the confirmation grant binds input, release, principal (not the previewed draft
  digest)" departs from design section 3 step 1. The header revision is bound, but a line edit does not
  move it, so lines can change between approval and press. Draft only, and Issue is confirmed on total
  and line set.
- Unverified: whether a record's stored company can change after issue. If it can, the reader and the key
  (both by company) would treat an issued line as new. I found no rule either way.

====================================================================
SMALLER NOTES
====================================================================

- open_item_supplied_by_key_prefix filters with left(supply_key, n) = prefix, which no index serves; each
  press scans every consume-once row of the company (released ones too). Fine now, grows with history.
- The issue fence runs one FOR SHARE query per row per cell (100 lines x 5-9 cells). All rows of one source
  share the same cells; cache per (record, key).
- #sourceCell and prepareAuthorization read a source by record ID without the company (rows[0]). Same
  pattern as the existing source fence and slice 1; only matters if one ID lives in two companies.

====================================================================
WORDING
====================================================================

- Preview (render.ts): "A billed line stays on its invoice until the Customer, Currency ... or the line
  itself changes" omits the company and, when the earned day is a header date, that date (it is fenced).
  "becomes a line on an {Invoice}" hardcodes "an".
- Gate refusal: "RP-13: Bill work order is not available in this record's current state." The design
  sentence names the state and the remedy ("RP-4 is In progress; bill it once it is Done.").
- A malformed stored amount answers "Something changed while you were billing; try again." (cents(),
  docgen-bill.ts:141); retrying never helps.
- Record: claim 4 and the Gates section still say 0139; the record-claim block lists
  db/migrations/0139_open_item_consumed_once.sql and head 5a07d2385; the file is 82 lines against its own
  80-line commits. Status should move off "CI RUNNING" with the run cited.


# Confirm read after fix round 1

VERDICT: MERGE. All three FIX items, the merge gate, gaps a-e and the three rulings are closed. I found no new way
to bill a line twice, bill a wrong amount, tax or currency, or post unbalanced. Three notes at the end; none blocks.

Read: origin/packet/X5-DOCGEN-2 at 006e9c29d. Production and test changes are all in b73c62a80; 02f235123,
f04bd5172 and 53bf03893 change the controls manifest only; bdcb883a2 and fb7016d7d the schema snapshot only;
54ec121a9, a34c0e8b9 and 006e9c29d the record only. So CI run 48526521766 (on 54ec121a) covers the tip's code.
Read-only, by code reading. Nothing was run: no pnpm, no PostgreSQL, no controls. The CI run was read with gh:
success on 54ec121a. It does not run the controls; that they go red rests on the record's local run and my reading.

====================================================================
ITEMS
====================================================================

1. Header tax code fenced: DONE on every path.
   billFenceKeys takes taxOnHeader and adds the tax field ID (canonical-model/document-generation.ts:741-758).
   The parameter is required and the round changes one production call site, the press (docgen-bill.ts:261-265),
   which passes "tax field declared and not on the line"; a missed caller would not compile.
   The same key list builds both the stored cell and the review's comparison (:286, :428-439), so a changed
   header code makes the row stale and the press re-drafts under the new code. Issue compares every stored cell
   FOR SHARE (open-item-capability-executor.ts:1517-1520), blank as null on both sides.
   Case RP-15: TEST-GST -> TEST-EXEMPT, issue at 89.25 refuses lineSourceChanged, the press gives [1 withdrawn,
   1 drafted], the invoice line carries TEST-EXEMPT. Cells: 5 fixed + 4 declared = 9, under the cap of 12.
   A tax code on the line and a literal code are unchanged (line revision; digest).

2. Fixed-currency amount: DONE. The binder now refuses whenever the amount's currency is fixed and the bill
   currency is not that same literal code (document-generation.ts:548-553). Both sources of "fixed" pass through
   it: a money field (lineAmountCurrency :467-468) and an exact decimal declared in a fixed code. The stored
   branch is unchanged. Unit case: Fee in CAD with a currency field refuses, with USD refuses, with CAD applies.
   One binder serves Customize apply and the compiler, so there is no second path.

3. N2, tax code outside the catalog grammar: DONE. The press tests TAX_CODE_PATTERN and pushes a named per-line
   refusal (docgen-bill.ts:562-569). With any refusal the press writes no lines, so suppliedLineCells is never
   reached and the withdrawals commit. Case RP-15: "gst 5%" gives [1 withdrawn, 0 drafted], the sentence names
   Hose, the invoice has no lines. A malformed amount now takes the same per-line route instead of "try again".

Merge gate: DONE. db/schema.snapshot.json carries 0138, including the new return type of
open_item_line_invoiced (TABLE(line_id uuid, issued boolean)).

====================================================================
RULINGS
====================================================================

i.  notOnInvoice lifts when the invoice line (or its invoice) is archived: DONE, and safe.
    The guard reads each unreleased row's invoice line and refuses a draft row only while that line is live on
    a live invoice (docgen-invoiced-guard.ts:86-124, :139-164). The issued branch is as before: any issued row
    refuses, under either lock. If the invoice type's issue binding or storage cannot be resolved, the guard
    counts the line as live, so it never lifts on a guess.
    Why this opens nothing:
    - Twice: the supplied row stays unreleased, so the consume-once index still allows one live row per line.
      The next press withdraws it and inserts the new one in the same call.
    - Wrong amount: the old row can no longer issue. Issue refuses a draft row whose invoice line is not in the
      issued set (executor :1448-1449). If the invoice line is restored, issue still refuses on the source
      line's moved revision (:1476-1481).
    - Race with a press: the line write locks its row before the guard reads; the press re-reads line revisions
      FOR SHARE. Whichever commits second sees the other (edit second: the guard sees the new live row and
      refuses; press second: STALE).
    The press treats the same row as stale by the same test (docgen-bill.ts:485-486), so the guard and the
    press agree. Case SC-1: edit and archive refuse, archive the invoice line, edit 40 -> 55 succeeds, the press
    gives [1, 1] and one line of 55.00.

ii. Confirmation grant: accepted, recorded under Decisions. No code change. Nothing to confirm.

iii. Company change: closed as "it cannot change", which the ruling allows.
    Storage declares the company column immutableAfterCreate (compiler/storage.ts:1259 at the tip) and release
    verification requires it (module-runtime-interpreter.ts:13058). Update and move write only canonical field
    columns (columnAssignments, :6156-6179; the company column is not one). The only other company expression I
    found in the interpreter's writes is a predicate (:6056). The $company cell stays fenced and case RP-20
    proves issue refuses when the column is moved by the table owner.
    Limit of this check: a search of packages/ for "SET ... legal_entity_id =" found nothing, but I ran it on
    the shared checkout (48f0cdbc, another branch), not on the packet tip.

====================================================================
GAPS a-e
====================================================================

a. Present: concurrent presses (RP-16, 2 live consume-once rows), press after void (RP-17), negative amount
   (RP-18, 0 rows), customer link (RP-19), $company (RP-20). The header-fence control now kills the customer,
   company and header-tax cases too.
b. Present: notOnInvoice case and its own control; archive of an issued line; the unbound control now mutates
   the single refusal line, so it covers both branches.
c. Done: the posting is asserted with deepEqual on the whole set. In cents: Cr other income 13500, Dr
   receivable 23100, Cr revenue 8500, Cr GST 1100. Credits 23100 = debit 23100.
d. Done: the shared binder refuses a bill whose operation is not humanRequired (document-generation.ts:433-436),
   with a unit case and its own control. The older apply control now reds through the binder's sentence.
e. Not shown by CI (no expected-red job in the run). The record says all 15 controls were red for their
   declared kills locally after the renumber. I did not run them; by reading, each new kill fails for its
   declared reason (see Controls below).

Wording and record items from the first review: closed. The preview names the company and a header earned day
or tax code, picks a/an, the gate sentence names the state and the remedy ("RP-13 is Cancelled; bill it once it
is Open or Done."), a malformed amount says what is wrong, and the record says 0138 and BUILT with the run.

====================================================================
CONTROLS AND 42P18
====================================================================

By reading the whole manifest at the tip (15 entries); not run. Eight entries were added or changed this round;
all mutate TypeScript. None removes or retypes a bound SQL parameter, so none can go red on 42P18:
- header-tax-unfenced drops the key from a TypeScript list (one fewer column in the generated SELECT, same $n).
- not-on-invoice-unchecked short-circuits before the query. invoiced-unbound drops the throw.
- fixed-currency-relabelled, binder-confirmation-none and confirmation-none are unit-level.
- withdraw-rolled-back (new kill RP-15) makes the press refuse when any refusal exists; the refusal text carries
  the declared "gst 5%" sentence.
- header-fence-skipped (three new kills) empties the cell loop and keeps the hold read. Traced per kill:
  RP-15 and RP-19 then issue and fail on their declared message. RP-20 too: the hold read is by record ID, and
  module-table row security is tenant and environment only (compiler/storage.ts:130-141), so the row with the
  moved company is still read, issue succeeds, and the test fails on "must not issue for a record of another
  company", not on a leftover lineSourceChanged.
The "original" strings I counted at the tip occur once each (both guard strings, the apply string, the two
canonical-model strings, the executor loop line).
CI run 48526521766: every job green, including shard 78, unit, architecture and the CI gate.

====================================================================
NOTES (not blocking)
====================================================================

- The guard's draft test looks only in the invoice types of generations that declare a lock on this line table
  (locksOf, docgen-invoiced-guard.ts:66-72). A draft row on another document type (a second generation on the
  same lines with no lock) used to refuse the edit under notOnInvoice and now does not. No money risk: issue
  still refuses on the line revision. Decide whether that is the intended meaning of the lock.
- A tax code that fits the grammar but is not in the catalog (say "FOO") is still drafted; the new sentence
  ("not a code in the tax catalog") is only said for a grammar failure. Whether issue refuses "FOO" is in code
  this round did not touch and I did not read.
- Record: the record-claim head is 53bf0389; the tip is 006e9c29 (three record-only commits later).

## Orchestrator ruling (2026-12-10T12:39Z)

MERGE. Migration renumbered at integration to the next free number (planned 0141, after 0138 SIGN-SLOT-S2, 0139 LINKED-STEP-S2, 0140 LINK-SET-LATER-S2). BILLING-RULES-S1 merges this tip.
