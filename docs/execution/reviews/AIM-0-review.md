VERDICT: FIX

Review of packet AIM-0, origin/packet/AIM-0 @ b42918d49 (code 1ec7dbba4), base origin/packet/TRAIN-3 5ea65f0fd.
Read-only, from a git archive in /tmp/claude-1000/aim0-review-1893261. Paths below are under test/fixtures/ai-import/ unless stated.
Design: docs/design-notes/AI-IMPORT.md and docs/execution/reviews/AI-IMPORT-DESIGN-design-read.md on origin/packet/AI-IMPORT-DESIGN (c2f4b001).

What I ran: the corpus test (12/12 pass), build.ts --check (exit 0), my own independent readers over every CSV, XLSX and PDF
(python zip/xml and raw PDF text, not the packet's oracles; node_modules borrowed from the 2rain-greenfield-orch worktree because the shared checkout's are stale, zod 4.1.12 vs 4.6.6), a hand re-add of every money total, and 12 gold mutations.
Every money total, row count, duplicate group, date-evidence row and stock quantity in the five gold files agrees with the bytes.
No float on any money path (test uses BigInt at scale 4). The findings are about gold that contradicts the design, gold that is
internally inconsistent, and the test not catching wrong gold. pdftotext/openpyxl are not installed here, so the record's
"outside readers accept the files" gate is not re-verified.

FINDINGS

1. [High] Handyman job log: gold imports a keyless money/document table the design refuses.
   handyman.ts:361-395 (table `jobs`): sourceKey null (369), purposes ['document'], importRows 7 (372), Owing imported 1909.85
   reconcileOn 'fileTotal' (384-386). Design §4 [A12] / design-read amendment 12: "Documents and money rows without a source key
   are refused (aiImport.noSourceKey)"; only keyless masters may import after the tick. This is the corpus's only keyless table
   with money, i.e. the natural fixture for the AIM-4 control "Keyless money rows", and its gold says the opposite.
   Failing example: AIM-4 correctly refuses jobs-log.xlsx; the AIM-9 eval scores it wrong against importRows 7 / 1909.85.
   Fix: gold must state the refusal (importRows 0, imported 0.00, a `refused: 'noSourceKey'` marker on the table), and the record
   should name this table as the keyless-money case. Add a test rule: sourceKey null + purpose document/opening* => importRows 0.

2. [High] A relation miss holds the row in six places and silently imports it in three; nothing in gold says which rule applies.
   Held as unknownReference: harbour open-invoices row 17, stock-count row 12, fabrication jobs row 7, rental contracts row 7,
   logistics loads rows 7 and 9, handyman jobs row 6.
   Imported despite the miss: fabrication.ts:816-827 `job-materials` row 7 (FLAT-0375x3; nonImportRows [], importRows 11, miss
   declared at :902) and rental-repair.ts:768-783 `repairs` rows 3 and 5 ("Customer's own: ...", misses at :884-885, importRows 5).
   The repairs case looks intended (free text in a link column) but is not expressed; the FLAT-0375x3 line looks like an oversight.
   Failing example: a profiler that holds the J-2614 line 2 (unknown part) exactly as it holds the unknown-customer job is scored
   wrong; one that imports it is scored right, for no stated reason.
   Fix: add `required: boolean` (or `onMiss: 'hold' | 'leaveEmpty'`) to the link disposition / RelationGold, set it per relation,
   hold FLAT-0375x3 or mark it optional, and add a test: for each relation, rows carrying a miss == rows held unknownReference
   when the link is required, and none when it is optional.

3. [High] The corpus test does not catch a wrong gold value in the fields the AIM-9 gate scores to zero tolerance.
   Gold values are typed literals in the business modules, so a wrong value plus a rebuild is all it takes. Each mutation below
   was made in the module; only test 2 (gold.json drift, which a rebuild clears) went red, every semantic test stayed green:
   a. money.kind swapped gross<->open on Open Invoices (harbour-supply.ts:930,936). A29 gate: "zero wrong gross versus open".
   b. reconcileOn swapped between Open Balance and Amount (harbour-supply.ts:866,875); test only checks personResolves
      (test/unit/ai-import-corpus.test.ts:633-637).
   c. C-099 invoice no longer held: nonImportRows entry removed, importRows 7, excluded 0.00, imported 4182.40
      (harbour-supply.ts:846-874). Test 8 derives `excluded` from gold's own nonImportRows (test:617-623), so a self-consistent
      wrong answer passes. The record's "Controls" mutation only moved the total or the miss alone, never both together.
   d. arithmeticMismatch moved from loads row 8 to row 10 with totals adjusted (logistics.ts:644,655-656). Reasons
      unknownReference, arithmeticMismatch, nonBaseUnit, groupHeader, title, blank are never checked against the bytes
      (test:440-470 checks only subtotal, grandTotal, blankKey, negativeQuantity, typeMiss).
   e. newKeys ['C-041'] (harbour-supply.ts:741): test:835-836 checks only length 1; reExportOf is never compared to the original.
   f. valueMap NET30 -> 'Net 45' (harbour-supply.ts:147); column type money -> text (price-list 'Price CAD', harbour-supply.ts:479; only `integer` is type-checked, test:531-535); handyman jobs
      sourceKey ['Date'] (handyman.ts:369). All green.
   Fix (cheap, all computable from the bytes): open column <= gross column on every row and differs on at least one;
   exactly one total with fileTotal per table may be 'fileTotal' and it must be the open-kind column where one exists;
   unknownReference rows == rows carrying a required-link miss (finding 2); arithmeticMismatch rows == rows where declared
   parts do not sum (gold must name the parts) and no other row mismatches; nonBaseUnit rows == rows whose unit differs from
   the linked item's Unit; re-export keys minus original keys == newKeys and common rows byte-equal; resorted keyless file is a
   permutation of the original and not identical in order; column.key === sourceKey membership; money/decimal columns parse as
   exact decimals on every non-held row.

4. [Medium] Every relation with a miss sits below the design's candidate-relation threshold.
   Design §3 (AI-IMPORT.md:136): a candidate relation needs >=95% of distinct values contained. In the corpus:
   open-invoices.Name 2/3, stock-count.SKU 10/11, fabrication jobs.Customer 7/8, contracts.Asset # 5/6, loads.Account 8/9,
   loads.Tractor 5/6, handyman jobs.Client 7/8, job-materials.Part no 9/10, repairs.Equipment 3/5.
   Failing example: AIM-1b built to the design finds no relation from Open Invoices to customers, so C-099 is never listed as a
   miss and the 3,872.40 answer is unreachable. The tables are too small for one miss to stay above 95%.
   Fix: either enlarge the referring tables or (better, one line) record in AIM-0's "Filed" that the 95% rule cannot hold on
   small tables and AIM-1b needs an amendment (e.g. "at most N misses or >=95%"). Do not leave it for AIM-1b to discover.

5. [Medium] Re-export fixture differs from the design's §12 row and from the numbers later controls quote.
   harbour-supply.ts:726-741, customers-2026-11-03.csv: same order as customers.csv (design: "re-sorted"); still carries the
   C-007/c-007 group and the blank-code row (design: "zero duplicates"); links 39 and creates 1 (design and the AIM-4/AIM-7a
   controls: "40 linked, 1 import"). Gold has no linked count at all. No row is changed, so "update by key" (§7.1) has no fixture.
   Also file names differ from the design table (customers-reexport.csv, contacts-nokey.csv) and the non-base-unit line moved to
   its own file; the record does not say so.
   Fix: re-sort the re-export, add `linkedRows` to gold (39, or state the duplicate/blank handling that gives 40), change one
   existing row's Terms to give an update-by-key case, and list the renames in the record.

6. [Medium] Duplicate rows are encoded two ways.
   Exact duplicates in harbour items (harbour-supply.ts:757-758) and rental repairs (rental-repair.ts:782-783) appear in both
   nonImportRows (reason 'duplicate') and duplicateGroups; the exact duplicate in handyman clients (handyman.ts:320-321) and the
   folded-key group in harbour customers (harbour-supply.ts:720-721, 737-738) appear only in duplicateGroups.
   Failing example: a consumer that excludes money by nonImportRows (as test:619 does) would count a duplicate's money as
   imported for any future table encoded the second way; today only repairs has money and happens to use the first way.
   Fix: one rule (I suggest duplicateGroups only, and totals exclude rows 2..n of each group), asserted in the test.

7. [Medium] 15 of the 43 required cases are proven only by the module declaring them.
   test:801-896 has no evidence check for: resorted-keyless, blank-key, leading-zeros, report-title-rows,
   subtotal-rows, grand-total-row, thousands-grouping, unknown-reference, unknown-sku, negative-quantity, two-locations,
   choice-like-new-field, value-map-onto-choice, mixed-units-column, link-by-name. Deleting the resorted file's shuffle, or the
   `1,234.50` text cell, leaves "every required case present" green. Claim 4 ("every required case present") overstates.
   Fix: one evidence predicate per case (most are one line over the bytes), and fail when a declared case has no predicate.

8. [Medium] Messy cases the design lists that no file holds.
   §3 "bad rows: wrong column count" (no ragged row anywhere); `sameKey` duplicate (kind exists at gold.ts:178, unused: no two
   rows with the identical key and different content); a status column on an EXISTING type and a signature/approval column
   (A13 control "no effects, no signatures" has no fixture); a table over 24 columns (§4 schemaTooLarge); a new choice value on
   an existing choice field (`addChoice`: COD is mapped onto "Due on receipt" at harbour-supply.ts:149 instead, a judgment an
   honest mapper can disagree with); a per-row currency column. Also the fuel statement's own total line (logistics.ts:432,
   "Statement total 3,603.74", which does equal the six rows) is not in gold, so the "AI-read source total" has no answer.
   Fix: add the ragged row, a sameKey pair and a signature/approved-by column now (small); file the rest in the record.

9. [Low] Gold mapping inconsistencies an eval will trip on.
   Email -> party_contact_summary in harbour and logistics, but -> newField "Email" in fabrication, rental and handyman, with no
   alsoAccept either way. handyman Address -> newField on party (handyman.ts:332) although the release has a party_address
   type. mill-cert and rate-sheet have a sourceKey (fabrication.ts:868, rental-repair.ts:849) but no column with key: true.
   fuel-statement Date has no dateOrder and Amount no money block (logistics.ts:801-). lane-rates "Rate per km" is type
   'decimal' with a money block. DL # is skipped but not marked secret, so licence numbers would reach model samples unless the I3 secret classifier catches the header.
   Fix: add alsoAccept where two answers are right; make key/dateOrder/money mandatory per type in the test.

10. [Low] Synthetic-data notes. Nothing real or secret-looking found: all mail is .example, phones 555-01xx, VINs/licences
   carry SYN, canaries are labelled, the XLSX zips have no docProps and the PDFs no /Info author, every business name ends "(synthetic)".
   a. rental-repair.ts:191 `4111 1111 1111 1111` is a Luhn-valid test card number that is not in `canaries`; a secret scanner
      may flag it and the AIM-2 red will not look for it. Add it to canaries or swap for a non-Luhn dummy.
   b. rental-repair.ts:379 "Honda pump WB20" is a real brand and model; use an invented one.
   c. Customer names inside the files are generated word pairs with no "(synthetic)" (e.g. "Lighthouse Towing", "Bayview Marine
      Services") and will coincide with real businesses by chance; the record's line "every company carries (synthetic) or an
      invented name" is true only in the second sense. No contact data is real. The synthetic test (test:783-798) only checks
      e-mail domains and one phone format.

11. [Low] Record accuracy. AIM-0.md:19 and logistics.ts:391 say terms are "typed five ways"; the file has four spellings that
   map to Net 30 (NET30, N30, "Net 30 days", net30). "Mutation check run once" (Controls) is true but did not exercise the
   self-consistent case in finding 3c. Wiring is fine: package.json and reachability-producers.ts:158 both append after
   ai-coverage-reachability; .gitattributes keeps BOM/CRLF; no product code touched.

FOR THE OWNER
The sample files and the arithmetic in the answer key are right to the cent, and the data is clearly made up. But the answer key says to import the handyman's job log even though the design says a money list with no ID column must be refused, and it treats "this row points at something that does not exist" two different ways without saying why.
The test that guards the answer key would not notice several wrong answers (which column is "still owed", which rows are held back), so those should be tightened before the AI is graded against it; this is a day of test and gold edits, no product code.

## Orchestrator ruling (2026-12-11)
FIX: all eleven findings. The gold follows the design (AI-IMPORT-DESIGN with its amendments); where they disagree, the design wins. (1) The handyman keyless money table is refused in gold, per amendment 12. (2) One stated rule: an unknown reference holds the row in every table; the gold is fixed to match. (3) The corpus test reds on each listed wrong-gold mutation, and each is an expected-red control. (4) Relations meant to be found meet the 95% containment rule; keep one deliberately below it, whose gold says it is not linked. (5)-(9) as written, including the missing messy cases. (10) Replace the card number with an obvious canary that fails Luhn, and the product name with an invented one. (11) Correct the record. If packet/AIM-1b's fix lane reads this gold, it merges your tip; do not edit AIM-1b's files. Reviewer: Fable 5.2.
