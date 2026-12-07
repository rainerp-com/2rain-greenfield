VERDICT: BUILD WITH AMENDMENTS (12 amendments: N1-N8 production, W1-W4 wording and record). Not a redesign.
Buildable now: slice 1 (Raise) for a header-only Raise; Raise with lines only after N1.
Not yet: slice 2 (after N2-N7 are in the note; 1B needed only for an invoice type already published, W4).
Slice 3 (after slice 2 and N8; its own wait on 1B has no basis in 1B's diff, W4).

X5-DOCGEN confirming design read, 2026-12-06. Read-only: nothing edited, committed, pushed or checked out; no pnpm.
Read: docs/design-notes/X5-DOCGEN.md, docs/execution/packets/X5-DOCGEN-DESIGN.md and
docs/execution/reviews/X5-DOCGEN-design-read.md at origin/packet/X5-DOCGEN-DESIGN aab34fc91 (a git archive).
Verified against origin/main 79fdcdac3 (archive; the branch differs from main by those three files only).
Siblings: PARTS-FROM-STOCK-1 c887ad48b, TIME-CLOCK-DESIGN c780ce4c3. Local refs as they stood; no fetch.
BILLING-BINDINGS-1B is not in the local refs; its remote tip ff57a6df1 was read through the GitHub compare
listing only (file names and commit titles, not the diff).
"Note :N" is a line of X5-DOCGEN.md at aab34fc91. Every other file:line is on main 79fdcdac3.

=====================================================================================================
1. IS EVERY ITEM OF THE FIRST READ ANSWERED IN THE NOTE (not only in the table)?
=====================================================================================================

Answered in the note text, and the code it leans on is as cited:
A1  earned day declared, passed as earnedThrough (note :99-102, :154-161). Code agrees: 0102:608-610 refuses a
    blank or later day; 0093:135-137 reads only earnedPeriodEnd or earnedThrough. The document day is a field a
    person fills on the invoice (0093:156 documentDateFieldId); writeSuppliedDraft does not write it
    (executor :2081-2093). So "change the invoice day" is a real way out. Gaps: N4.
A2  per-line role and one bill generation per (line table, document) (note :94-98, :145-152). Gap: N3.
A3  line revision plus named header fields (note :163-166); issued rows on line revision (:236-237); mixed press
    (:238). lockTotalledParents :3847 only locks; the line-fill path bumps the header at :1565-1566. Verified.
    New harm from this fix: N5. Arithmetic: N4.
A4  review walks live rows, withdraw-only press succeeds (note :230-241), D15. Gap: N2.
A5  (a) compared, not keyed (:245-246); (b) manyOpenDrafts (:243-244); (c) anchor on the row, checked at issue
    (:253-254, :268); (d) anchor customer check (:246-248). Gaps: N8, W3.
A6  consume_once column and neutral index (:265-267); D4 tests the index with the review bypassed (:390). The
    existing key is draft-only (0082:40-41). Answered.
A7  reader and the invoiced operand (:269-275). Answered; see W2 for what the reader can key on.
A8  NOT answered in substance: the fix named does not run on main for an ordinary target. N1.
A9  gatherFrom on both suppliers, counterparty kind (:135, :177, :279-284). Answered.
A10 link kind needs LINK-LATER on a published type, counterparty kind does not (:184-189, :378, :380). Answered.
    origin/packet/CUSTOMIZE-LINK-LATER exists (657ff21b0) and is not an ancestor of main 79fdcdac3.
A11 scale, zero/negative/blank, fixed code, copied cells (:335-340, :346-347). Code agrees (executor :2057,
    :2114-2128). New harm: N6.
A12 tagged lines, opaque line key (:103-113, :467). Answered.
A13 key without the generation id (:215, :467), D16. Answered; new harm: N3.
B1  re-cited; spot checks hold (executor :1396, :1437-1443, :1445-1466, :2043, :2103-2111, :2160;
    billing-generate.ts :513-574, :576-603; billing-binding.ts :204-214 [the check is :204-219], :230-236,
    :464-479; interpreter :2138-2154, :3847).
B2  answered, but by adding a wait the read did not ask for, with a reason that 1B's diff does not bear out. W4.
B3, B4, B5, B6, B7 answered (:347-349, :227-229, :31-34, :197, :299-305, :396).
C1  answered (:413-428). The "bound like lineStock" precedent is a design, not code: W2.
C2  answered as route 1 (:430-455). Fit is not proven for the owner's own flow: N7.
C3  answered (:457-461), subject to N7.
D1-D6 each a door with a recommendation (:472-491). E answered (:376-381, record :41).

Record table (X5-DOCGEN-DESIGN.md :14-41): every row points at text that exists. Two rows claim more than the
note delivers: A8 ("Raise runs the target's own create with templateLines", N1) and C1 ("no shape conflict",
true only because lineStock is not built, W2).

=====================================================================================================
2. AMENDMENTS — PRODUCTION (fix in the note before the slice named)
=====================================================================================================

N1. Raise with lines cannot run through templateLines on an ordinary target.  [slice 1, lines only]
    Where: note :288-292, :378, D1 :387; record row A8.
    Code: lines are inserted only inside `if (selection && surface)` (module-runtime-interpreter.ts:2038). A
    create that carries templateLines with no selection throws "Creation from this record template requires a
    current reviewed application" (:2392-2406). The selection is a platform.record_template_creations row for
    the same principal, company, operation and request key, with the same header digest, written by a prior
    review call (db/migrations/0069_record_template_library.sql:422-440). It also needs an active record
    template binding and a document editor with a line-number field on the target (:1715-1719, :2166).
    Scenario: Repair order is a plain Customize type with a Lines table and no saved template. The yard presses
    Raise repair order on INS-9. Create refuses; no RP-4. If the builder works round it with insertRecord, the
    first read's A8 harm returns (Amount not derived, then billed).
    Amend: slice 1 moves the per-line loop at :2155-2227 (lock parent, derive, prepare, overflow, insert,
    selection check) and the totals check at :2230-2240 into one function that both the template path and Raise
    call, without the template selection. Say so in §3 and under Critical paths. Keep the 100 cap. D1's
    "derived" case must use a target with no template binding. Header-only Raise is unaffected.

N2. A stale line whose re-draft refuses holds the whole invoice; in one case there is no way out on the
    source.  [slice 2]
    Where: note :233-234 (stale: withdrawn and re-drafted), :240-241 (only the gate is exempted), :319
    ("withdraws and re-drafts, or refuses counterpartyDiffers"), :344-353.
    Scenario 1: Hose is billed onto the RO-3 draft. The mechanic then blanks its Kind, or its Done on date, or
    sets Amount to 0. Next Bill: the row is stale, so withdraw and re-draft; the re-draft refuses roleMissing /
    earnedDayMissing / amountInvalid. One transaction, so the withdraw is rolled back. Issue refuses
    lineSourceChanged (executor :1440-1444). Archiving the invoice line by hand does not help: the next issue
    still refuses (executor :1432-1435; 0082:143). The rent on the same invoice waits until someone repairs the
    repair line. A hold with a way out, but the way out is on another record and no sentence points there.
    Scenario 2 (the one that needs the amendment): RP-4's customer is corrected from Acme to Beta after billing.
    Withdraw, then counterpartyDiffers against RO-3's Acme draft; rolled back. RO-3's invoice cannot issue while
    RP-4 is, correctly, Beta's. The only way out is to make RP-4 wrong again.
    Amend: a press always commits its withdrawals. A line that cannot be re-drafted is withdrawn and named in
    the result; only the new draft part is refused. Say it in §3 step 3 and add a control beside D15.

N3. After a generation is retired and declared again, open drafts issue with the old role or tax.  [slice 2]
    Where: note :215, :324, door D1 :474-476 ("retire, fix its tax setting, and declare it again").
    Scenario: Hose and Labour sit on an open draft with tax GST 5%. The owner re-declares with the right tax
    code (or a corrected Kind-to-role map). The key is unchanged, the line revisions are unchanged, so the review
    finds nothing stale (:233-234 lists line, header fence, anchor, invoice line; not the declaration). Issue
    posts the old tax or the old account.
    Amend: each supplied row records the digest of the declaration it was drafted under (role map, tax, earned,
    amount field, copy). A draft row with another digest is stale. Issued rows are untouched. Add to D16.

N4. The header fence can hold fewer fields than the member accepts, and misses the earned-day header field.
    [slice 2]
    Where: note :134 (fence max 8), :163-165 (four always, "and up to 8 more"), :268 (header_fence ≤ 8).
    Scenario 1: a business declares 6 fence fields. With counterparty, currency, anchor link and company that is
    10. Apply accepts; every press refuses in the core, or the row silently drops two.
    Scenario 2: earned is a date field on the header (allowed, :100, :156). RP-4 is billed with Done on 12 Dec;
    the invoice day is 10 Dec; Issue refuses and the sentence says "change ... the line's date" (:160-161). The
    office corrects the header date to 9 Dec. The header date is not fenced and the line revision did not move:
    nothing is stale, the row keeps earned_through 12 Dec, Issue still refuses.
    Amend: one number (fence max 4 declared, or header_fence ≤ 12). A header earned field is always in the fence.

N5. A repair billed and then cancelled or sent back still issues.  [slice 2]
    Where: note :166, :240-241, :318 ("nothing"), D18.
    Before the amendment the whole header revision was fenced, so any state move held the draft. Now none does.
    (The header-field fence was the first read's own A3 recommendation; this is its side effect.)
    Scenario: RP-4 is billed in Done. The customer disputes; the office moves RP-4 to Cancelled
    (PARTS-FROM-STOCK.md:31 has that state). Nobody presses Bill again. The gathered invoice is issued with the
    hose and labour of a cancelled repair.
    Amend: the bill declares the states in which a drafted line stays issuable (the gate states by default, plus
    any the business adds, such as Invoiced and Closed). The state is compared at issue for draft rows, and a
    press outside those states withdraws. D18 gains "moved to Cancelled: issue refuses, next press withdraws".

N6. One no-charge line blocks billing the whole record.  [slice 2]
    Where: note :346-347 (amountInvalid for zero, negative or blank), with no word on the other lines.
    Scenario: RP-4 has a warranty clamp at 0.00 beside the hose 85.00. PARTS needs the clamp as a host line to
    take stock, and host lines are editable only in the initial state (PARTS-FROM-STOCK.md:69). In Done the press
    refuses amountInvalid; the line cannot be removed without reopening RP-4.
    Amend: a zero or blank amount is skipped and named in the result; only a negative refuses. A press where
    every line is zero says so. (A zero line later given an amount has a new revision and is drafted as new.)

N7. Route 1 is not proven for the owner's own repair order, and one rule it relies on is unwritten.  [slice 2
    shape; TIME-CLOCK slice 6]
    Where: note :47-52 and D6 (parts and labour in one Lines table, one press); :450-455 (time approval cannot
    write that table after Open, or while a slip waits, on a PARTS host).
    Fit of the rate ruling: a rate the business keeps and copies to the line needs nothing new from X5 or
    Billing (bindRatePlan refuses line tables, billing-binding.ts:204-219). That part holds. TIME-CLOCK.md:565-576
    still says the price comes from bindRatePlan and keeps time_invoice_sources; its rewrite is owed, as noted.
    Scenario 1: labour goes to a second line table (the note's own way out, :453-455). Then it is a second
    generation and a second press, and D6 "one press posts parts and labour" is not the owner's flow.
    Scenario 2: Ben's 1.5 h is on an issued invoice. A late entry for the same day is approved. If time approval
    writes a fresh line holding 2.5 h, the new line has a new key: 1.5 h is billed twice. If it refreshes the old
    line, the row is issued and only named.
    Amend: X5 states the feeding rule: a block that writes source lines must never restate an invoiced quantity
    on a new line; it adds a line for the difference, and the invoiced operand (notIssued) refuses a refresh of
    an issued line. Say in §9.2 which of the two write paths the walkthrough assumes, and make D6 match it.

N8. Declaring gathering on an invoice type that already has supplied drafts is undefined.  [slice 3]
    Where: note :242-249, :253-254, :268, :276.
    Scenario: slice 2 is live; RP-4's lines sit on their own draft, and Billing has an open rent draft for RO-3.
    The owner declares gathering by Rental order. Both drafts have a blank link and rows with no anchor. Generate
    finds no draft for anchor RO-3 and opens a second one beside its old one; whether the old rows are stale is
    not said, and neither is what the new issue check does with a blank anchor. Outcomes range from two rent
    bills to an old draft that cannot issue.
    Amend: either apply refuses the gathering member while a live supplied draft of that type exists (naming
    them), or a row with no anchor is stale for both suppliers and is moved on the next press, and a blank anchor
    passes the issue check only on a type with no gathering. Add a control.
    By counterparty, hand-made drafts: note :242 counts every live draft of (document, company, anchor). For
    the counterparty kind that is every open draft for the customer, a clerk's own included. Two hand drafts for
    Acme: Generate and Bill refuse manyOpenDrafts for all of Acme's rentals and repairs. One hand draft: rent
    and repair lines land on the clerk's draft. Today Generate reuses only drafts that hold its own lines
    (billing-generate.ts:528-543). Amend: only a draft that already holds supplied lines, or that a supplier
    created, counts as the anchor's draft; hand drafts are left alone.
    Also by counterparty: one customer with an open CAD draft and a USD repair. Currency is compared, not keyed
    (:245-246), so the USD Bill refuses until the CAD invoice is issued. For the counterparty kind put currency
    in the key, or say this is intended.

=====================================================================================================
3. AMENDMENTS — WORDING AND RECORD
=====================================================================================================

W1. Lock order (note :225-226): X5 locks the source header, then its lines. A line edit locks its own row, then
    the header (module-runtime-interpreter.ts:3841-3845, FOR NO KEY UPDATE at :3890). Opposite orders: a press
    and a line edit at the same moment can deadlock and one fails with a database error. Lock lines, then header.
W2. (a) "Bound like PARTS's lineStock operand" (:272-275, :419-423): lineStock exists only in the design on
    c887ad48b; no code. Say "as PARTS designs it" and keep the composability proof in slice 2.
    (b) The message "credit that line before changing it" (:275) is a dead end until slice 4: only void releases
    (0082:151-152). Until then say "void the invoice".
    (c) The reader is "by supplier and source record" (:269), but with the header out of sources a row carries
    only the line. Key the reader on the supply key prefix, which holds the source record.
W3. (a) "Two documents may each have their own" generation over one line table (:152): the same line can then be
    billed onto two invoice types. Say it is the owner's choice and put a sentence in the preview.
    (b) The anchor customer check (:246-248) does not say which link is used when the anchor type has two links
    to the customer type; name the document counterparty's declared one, or refuse.
    (c) A draft made by a supplier has no invoice day until a person sets it (executor :2081-2093). With
    earned: pressDay the line is always dated the press day; say the invoice day must be that day or later.
W4. The wait on BILLING-BINDINGS-1B is stated with the wrong reason.  [record; slices 2, 3]
    Where: note :198-202, :279-286, :379-380; record :12, :44-45.
    Found: 1B has no local ref, no packet record on main and no line in current-plan.md. It does exist on the
    remote: packet/BILLING-BINDINGS-1B ff57a6df1, six commits ahead of main 79fdcdac3, dated 2026-12-06. Its
    files are packages/compiler/src/storage.ts, packages/compiler/src/index.ts,
    packages/postgres-provider/src/module-storage-materializer.ts, tests, evidence and two docs. Its lead commit
    is "relax a released required field through relaxNotNull (S22)". It does not touch
    packages/customization/src/apply/billing-binding.ts or packages/postgres-provider/src/billing-generate.ts.
    (The files named 1b-* in the missions folder are a July packet, not this one.)
    Slice 2: the note says 1B "is changing" the inline relaxation (:199-200). It is not; billing-binding.ts
    :464-479 is untouched, so "one function moved" (first read B2) can be done on main today. What 1B does give
    slice 2 is the storage step that lets Name and Line number go optional on an invoice type already published.
    So the true rule is: slice 2 on a new invoice type needs nothing; on a published one it needs 1B landed.
    Slice 3: the note says both edits "sit in code 1B is changing now (bindRatePlan, Generate's draft choice)"
    (:285-286). 1B changes neither. Slice 3 waits on slice 2 only.
    Amend the note and the record to say this, with the 1B tip.

=====================================================================================================
4. THE POINTS ASKED BY NAME
=====================================================================================================

Double billing: closed for retire/re-declare (key) and for a second generation on one line table. Still open:
  N7 scenario 2 (a feeding block restating hours), N8 (gathering declared late), W3a (two documents).
Invoice that can never be issued: N2 scenario 2, N4 scenario 2, and N8. A4's own case (archived line) is closed.
Wrong account: N3 (old role or tax after re-declare). The per-line role itself is sound.
Labour route 1 and the rate as a business field: fits X5 and needs nothing from Billing. Fits PARTS only once
  TIME-CLOCK chooses its write path (N7). TIME-CLOCK slice 6 is still written the old way.
The key (source type, line table, document, source record, line key): right, fits supply_key (text ≤ 2048,
  0082:22) and the planned index. Its cost is N3 and W2c.
Slice 3's wait on 1B: not supported. 1B (ff57a6df1) is a storage relaxation; it does not touch bindRatePlan or
  Generate. Slice 2 needs 1B only for an invoice type already published (W4).

=====================================================================================================
5. WHAT MAY BE BUILT NOW
=====================================================================================================

Slice 1: yes, now, for Raise without lines. Raise with lines after N1 is written into the note. backLink on a
  published target still needs CUSTOMIZE-LINK-LATER (branch exists, not merged).
Slice 2: no. Needs N2-N6 and the N7 feeding rule in the note. Then buildable on main for a new invoice type;
  for a published invoice type it also needs 1B merged.
Slice 3: no. After slice 2 and N8. LINK-LATER for the link kind on a published invoice type, as the note says.
Slice 4: unchanged.

Not checked: whether a calculated Amount that reads a header field re-derives (and moves the line revision) when
that header field changes; the gateway source-read check and the session confirmation path (the note marks both
unverified and gives them to D3 and D7).
