VERDICT: BUILD WITH AMENDMENTS (20 amendments: A1-A13 production-harm, B1-B7 wording/record). Not a redesign.

X5-DOCGEN critical design read, 2026-12-06. Read-only: nothing edited, committed, pushed or checked out.
Read: docs/design-notes/X5-DOCGEN.md and docs/execution/packets/X5-DOCGEN-DESIGN.md at origin/packet/X5-DOCGEN-DESIGN
d1b36428b (base 54d9b5eb5). Verified against origin/main 79fdcdac3 (PR #200 BILLING-BINDINGS-1A and #203 merged;
migration top 0127) from a git archive, as the local refs stood; no fetch was run. Sibling designs read:
PARTS-FROM-STOCK.md at 54fc89c57, TIME-CLOCK.md at 3f4e46938. All file:line below are on main 79fdcdac3 unless a
note section (§) is named.

The two-member shape (declareDocumentGeneration create/bill, declareDraftGathering on the document) is right and
generic. The supply seam it leans on is on main as described. But slice 2 cannot issue an invoice as written (A1),
the walkthrough's own ledger is unreachable in v1 (A2), and several paths bill a line twice or leave an invoice
stuck (A3, A4, A5, A13). Each fix is additive to the note's shape.

=====================================================================================================
A. PRODUCTION HARM (must be fixed in the note before the slice that carries it)
=====================================================================================================

A1. On an invoice type that posts (the walkthrough's does), a billed line can never be issued: no earned date.
    [slice 2 blocker]
    Where: note §3 step 5 ("recordSuppliedLines with sources ... and no use fences"); no earned date anywhere in the note.
    Code: db/migrations/0102_ledger_cost_objects.sql:608-610 refuses the posting when any live supplied line of the
    invoice has earned_through NULL or later than the document day (openItemPost.unearnedSuppliedLine).
    db/migrations/0093_open_item_taxed_posting.sql:135-137 takes the day only from earnedPeriodEnd or
    earnedThrough; docs/design-notes/G12-S4-POSTING-MEMBER.md:82 states "A missing date also refuses". Billing
    passes it (billing-generate.ts:678); X5 does not.
    Scenario: RP-4's hose and labour are billed onto the RO-3 draft. The office presses Issue. The posting refuses.
    The rent on the same invoice cannot be issued either, until someone archives the repair lines by hand, which
    open_item_mark_supplied then refuses too (0082, "a supplied line still drafted ... not in that set"). D6 and D8
    cannot pass.
    Amend: the bill variant declares where the earned day comes from (a date field on the source or its line, or
    "the company's business day of the press"), X5 passes earnedThrough, the preview says it in a sentence, and one
    control proves a line dated after the invoice day refuses. This is a declared setting, per the owner ruling.

A2. Parts and labour cannot post to two accounts in v1, and the stated way round it is refused or bills twice.
    Where: §0 walkthrough and D6 post Cr parts 85.00 and Cr labour 135.00 from one press on RP-4; §2.1 allows one
    roleId per generation; §10 Q7 says "two generations on one source"; §6 refuses "a second generation with the same
    source and target".
    Scenario 1 (as written): one generation, role Labour. The hose is booked to labour revenue. Silent, wrong account.
    Scenario 2 (owner follows Q7, §6 relaxed): two generations over the same line table. The supply key is
    [generation, source, line] (§9 door 2), so the keys differ and the same line is billed twice: 220.00 becomes 440.00.
    Amend: move the per-line posting role (a choice field on the source line mapped to the document's roles) from
    slice 4 into slice 2; it is what the owner's repair flow needs on day one. Make the authoring rule "one bill
    generation per (source line table, document)", refused by name, and say so in §6. D6 then tests one press.

A3. A source record touched after billing freezes the invoice, and after issue the note does not say what happens.
    Where: §3 step 5 puts the source header at its revision into every line's sources; §3 step 6 calls a lifecycle
    move "re-checked at issue for free".
    Code: open-item-capability-executor.ts:1445-1466 refuses issue when any source revision moved or is archived.
    Fencing the whole billed header is the house pattern (Billing does it, billing-generate.ts:578-583). The harm
    here is specific to X5: its gate blocks the re-draft that the pattern relies on.
    Scenario 1: RP-4 is billed in Done. Before the invoice is issued someone moves RP-4 to Invoiced or Closed (both
    sibling designs give RP-4 a state after Done: PARTS-FROM-STOCK.md:27, TIME-CLOCK.md:28). Issue refuses for the
    whole gathered invoice. Bill again refuses generate.sourceNotReady because the gate is Done only. The draft
    cannot be issued and cannot be refreshed until RP-4 is reopened.
    Scenario 2: after issue, RP-4 moves to Invoiced (header revision moves). A line is then added. The note does not
    say whether the review compares the header revision for issued rows. If it does, every issued line reads as
    "edited after issue" and the press refuses; if it does not, say so.
    Amend: fence the line at its revision, plus a declared list of header fields (counterparty, currency, the anchor
    link, company) rather than the whole header revision; or keep the header in sources and re-draft header-stale
    lines regardless of gate. State that issued rows are compared on line revision only. State that a press with
    new lines and already-invoiced lines drafts the new ones and names the others.
    Unverified: whether a line add or edit bumps a totalled header's revision (lockTotalledParents,
    module-runtime-interpreter.ts:3847, only locks). The note must state it; if it bumps, the §5 row "a line added
    after billing: not stale" is false and D5's control changes meaning.

A4. A source line removed after billing can leave a draft line nobody can withdraw.
    Where: §3 step 3 reviews "per source line" and re-drafts stale rows. It does not say that a row whose source
    line was archived is withdrawn without a re-draft, nor what a press that only withdraws returns (the step ends
    "nothing new and nothing stale refuses").
    Scenario: the mechanic archives the hose line on RP-4 after billing. If the review walks only RP-4's live lines
    it never sees it: "Nothing new to bill". Issue refuses lineSourceChanged (executor :1460-1466). A hand archive
    of the invoice line is refused by open_item_mark_supplied. The gathered invoice, rent included, is stuck.
    Amend: the review walks the generation's live supplied rows for the source as well, and withdraws any whose
    source line is gone or archived. A withdraw-only press succeeds and says what it removed. Add a control.

A5. Gathering is only a lock; two drafts for one anchor are possible and the choice is undefined.
    Where: §3 step 4 "the one live draft of (document, company, counterparty, currency, anchor)"; §5 gives the
    advisory key (tenant, env, company, document, anchor).
    Code: the issue fence compares counterparty and currency only (executor :1437-1443); writeSuppliedDraft checks
    state, company, counterparty, currency only (:2103-2111). Nothing fences the gathering link.
    Scenario 1: a person creates an invoice by hand with Rental order = RO-3, or two exist after a hand edit.
    Generate and Bill then pick different drafts, or an arbitrary one: two bills, the thing the block exists to stop.
    Scenario 2: a person changes the draft's Rental order link from RO-3 to RO-5. RP-4's lines now sit on RO-5's
    invoice and issue succeeds. Wrong order, possibly wrong customer's paperwork.
    Scenario 3: RP-4 is entered for Beta by mistake and billed first. The draft for anchor RO-3 is Beta's. Nothing
    compares it with RO-3's own customer. Generate on RO-3 (Acme) is then refused until someone finds the cause.
    Amend: (a) say plainly whether counterparty and currency are in the key or refused; the note says both (§1 vs
    §3 step 4). (b) More than one live draft for an anchor refuses, naming them. (c) Record the anchor on the
    supplied row (or in sources) and compare it at issue. (d) Where the anchor type has a declared customer, compare
    it with the source's before the first draft is created.

A6. The index control (D4) cannot turn red, and the index names an engine inside the engine-neutral table.
    Where: §5 row 3, §8 D4.
    Code: the only unique key today is draft-only (0082 "open_item_supplied_lines_draft_key").
    Why it cannot turn red: in "billed, issued, billed again" the review refuses first; in "raced pair" both rows are
    drafts and the existing draft key already refuses. Dropping the new index changes neither case. The control text
    is also inverted (the new index has no issued_at exclusion to drop).
    Amend: test the index directly: with one issued row, call the supply function for the same key with the review
    bypassed and expect openItem.supplyDuplicate. Replace "supplier LIKE 'northstar.docgen:%'" with a neutral marker
    (a column such as consume_once set by the supplier), so a later supplier gets the same rule without a migration
    that names it. 0082 calls the table engine-neutral.

A7. The review has nothing to read with; slice 2 needs more SQL than "one index".
    Where: §3 step 3 (consumed = an unreleased row with this key), §6 ("already on invoice FN-000031"), §8 slice 2.
    Code: the table is closed to the runtime role; the readers in 0082 and 0093 take line ids or an item id
    (0082 open_item_supplied_state(lines), open_item_supplied_of(item)). Later migrations were not searched for
    another. Billing finds its rows through its own tables (billing_coverage_state). X5 has neither.
    Amend: slice 2 adds a core reader by supplier and source (key prefix or a source column), returning item, line,
    revision, issued, released. List it under Critical paths. The same reader answers "is this source line on a live
    invoice" for other blocks (see C1, C2).

A8. Slice 1's writer claim is false; using insertRecord as described skips calculated amounts and totals checks.
    Where: §3 "Record target", §8 slice 1 ("insertRecord reuse").
    Code: insertRecord (module-runtime-interpreter.ts:5603-5734) is a file-private function that checks required
    columns and relations and inserts. Calculated stored values, write rules, overflow refusal, selection checks and
    header totals validation are in its callers (:2082-2135, :2173-2239). It is not exported.
    Scenario: Raise repair order copies Findings lines into Lines through insertRecord alone. A calculated Amount
    (hours x rate, the note's own answer to Q6) is not derived. The line is saved blank or stale, then billed.
    Amend: Raise runs the target's own create operation with a server-built input, on the same path the template
    create uses (header plus templateLines, capped at 100 lines, :2138-2154). State the cap. D1 gains a case with a
    calculated field on the target line.

A9. Draft gathering as written blocks the owner's labour flow and its own per-customer option.
    Where: §3 "Billing's side": the compiler refuses a plan whose billed type is not the gathering link's target.
    §2.2 offers the counterparty link for "one open draft per customer"; §6 requires "an optional link".
    Scenario 1: invoices gather by Customer. The rental plan bills Rental order, which is not Customer: the compile
    rule refuses the existing, working rental binding.
    Scenario 2: labour priced by a rate plan on Repair order (TIME-CLOCK §9: "the price comes from billing") cannot
    gather onto RO-3's invoice, because Billing has no gatherFrom while X5's bill has one.
    Scenario 3: the core writes the counterparty on every draft header (executor :2082-2093). If that link is
    required on the type (not checked in this read), it can never pass "needs an optional link".
    Amend: one shared rule for both suppliers: the supplier reaches the anchor from its record either as itself or
    through a declared link. bindRatePlan gains the same optional gatherFrom (additive). The counterparty case is
    spelled out as its own gathering kind.

A10. Slice 3 depends on unbuilt work for any tenant that already invoices.
    Where: §2.2 ("the link must already exist on the document"), §8 ("CUSTOMIZE-LINK-LATER helpful, not required").
    Code: a link on a published type is still refused (test/unit/rental-customize-discovery.test.ts:183-185;
    RENTAL-CUSTOMIZE-GAPS.md:30). A record type bills under one plan and cannot re-bind
    (apply/billing-binding.ts:230-236).
    Scenario: the owner already has Invoice and a bound rental plan. To gather they must add Rental order to Invoice:
    refused. A new invoice type cannot take over the existing binding either.
    Amend: slice 3 depends on CUSTOMIZE-LINK-LATER (audit build item 1), or is scoped in writing to invoice types
    created with the link. Slice 1 has the same shape for backLink on an existing target type; say it.

A11. Amount scale, currency and copied cells are under-specified at the money boundary.
    Code: a supplied line is whole cents (executor :1990) scaled up to the document (:2114-2126); a document scale
    below 2 refuses (:2057).
    Scenario: a source Amount stored at 4 decimals (135.0050) or in a currency with 0 or 3 decimals. The note refuses
    a coarser target only for the create map (§6), not for bill.
    Amend: bill refuses at authoring a source amount finer than cents, and at press a zero, negative or blank amount
    by name (negative is credit-side, slice 4). State that a fixed currency code must equal the amount field's
    currency where the field carries one.
    Invoice total drift: the totals themselves are safe; issue recomputes from the stored lines and refuses a
    mismatch (executor :1298-1311). The open edge is the proposed copied cells: supplied lines go in by a raw
    insert with no derivation (:2116-2128). §3 excludes amount, role, tax code, parent and currency only. Add:
    a copied cell may not be a calculated field, an input to one, or a totalled field of the invoice line.

A12. The line source and the line key must be shaped now, or labour needs a redesign later. (Detail in C2.)
    Where: §2.1 bill.lines is a plain strict object; §9 door 2 keys by "source line".
    Scenario: a later block supplies lines that are not a line table (time entries). A strict object cannot gain a
    second form without changing the stored member that is replayed forever.
    Amend: bill.lines carries kind: "relation" from slice 2; the key's last part is defined as an opaque line key.

A13. If a generation can be retired and declared again (the note does not say), issued lines bill again.
    Where: §9 door 2, key [generation id, source record, source line].
    Scenario: the owner retires "Bill repair lines" and declares it again with a tax fix. New generation id, new
    keys: every already-invoiced line of every repair order is unconsumed and the next press drafts it again.
    Amend: key by (source type, line table, document) instead of the generation id, or refuse a new generation on
    a line table while a retired one has live rows. Say which, and add a control.

=====================================================================================================
B. WORDING, STALE CITES, RECORD (no harm on their own)
=====================================================================================================

B1. Stale against main. The S36 probe is at rental-customize-discovery.test.ts:322-324, not :298-300 (now S31).
    BILLING-BINDINGS is on main, not only on its design branch; the "depends: 1a merged" gate is met.
    draftLinesProblem lives at canonical-model/src/open-item.ts:1475. Re-base the note on 79fdcdac3 and re-cite.
    Other cites hold: writeSuppliedDraft :2043, recordSuppliedLines :2160, fence :1396 (comment :1386), void release
    :1700-1706, draft reuse billing-generate.ts:513-574, lock order :576-603, reusableDraft :352, open-item-role.ts:173
    (file is packages/customization/src/open-item-role.ts), supplier grammar and draft key in 0082.
B2. "One shared function, not a copy" (§2.3). On main the relaxation is inline (apply/billing-binding.ts:464-479).
    Slice 2 must extract it, so "bindRatePlan is unchanged" becomes "behaviour unchanged, one function moved".
B3. "Void that invoice or add a line by hand" (§6). Void refuses once anything is applied (executor :1728-1745).
    For a paid invoice the sentence sends the person to a dead end. Say "credit it or add a line by hand" there.
B4. Lock order (§3 step 2). The note cites "advisory keys before row locks" and in the same paragraph has Generate
    take the coverage row FOR UPDATE (billing-generate.ts:361) before the gathering key. No cycle follows, because
    only Generate takes coverage rows; say that instead of citing a rule the design breaks.
B5. Claim 1's "checked" list omits the existing copy-with-quantity machinery (line fill claims, migration 0089;
    progress links, module-runtime-interpreter.ts:5657-5665). Neither is a Customize member (patch.ts:646-692), so
    the verdict "a new block is needed" stands; name them and say why they do not serve.
B6. Unverified in this read, and unproven in the note: "the gateway also checks the source read grant" (§2.3, §4)
    and the session.ts confirmation path. D3 must include a case where the person holds the generation grant but not
    source read. Packet claim 6 (each slice ships a drafter choice draft, D13) was not examined either.
B7. D10's control mutates SQL inside a migration function; say how (a test-only replaced function), or the control
    is not runnable.

=====================================================================================================
C. THE OWNER'S REPAIR WORK ORDER: PARTS FROM STOCK AND LABOUR FROM TIME ENTRIES
=====================================================================================================

C1. Parts from stock: yes, X5's shape carries it, once A2 is in slice 2.
    PARTS-FROM-STOCK §9 (note lines 495-503) bills price from the work order's own lines through X5 bill and keeps
    stock on slips; the two meet only at the host line. That is exactly the bill variant. Two gaps to close in X5:
    - Parts and labour need different roles on the same record (A2).
    - A part put back after the invoice is issued (line cut from 4 to 3) is over-billed and nothing says so unless
      someone presses Bill again. X5 should offer the source a "this line is on a live invoice" read so PARTS's
      line-edit guard can refuse or warn (same reader as A7).

C2. Labour from time entries: not as TIME-CLOCK slice 6 describes it. Five mismatches, all closable additively.
    TIME-CLOCK §9 (note lines 565-576) versus X5:
    1. Entries are platform rows with append-only revisions, not a line table of the work order. X5's lines.relation
       and the issue fence's sources both need module records with a revision (executor :1446-1456).
    2. Many entries make one invoice line (a line per worker). X5 is one source line to one invoice line; a supplied
       row holds at most 8 sources and 8 use fences (0082 CHECKs).
    3. The amount is hours x a billing rate. X5 copies a stored amount and never computes (Q6).
    4. TIME-CLOCK keeps its own time_invoice_sources table. That is a second record of what is billed; a void
       releases the core's rows (0082 open_item_mark_supplied) but not that table, so an entry stays locked after a
       void, or is freed while still billed.
    5. TIME-CLOCK releases an entry when a credit note fully credits the line. The core releases only on void or
       withdraw. There is no credit release today.
    Two routes fit without a redesign. Decide before X5 slice 2 fixes its stored shapes.
    Route 1, host lines (recommended): the meeting point is the work order's line, as for parts. Time approval
      writes or refreshes labour lines on the work order (worker, hours, rate, amount as a calculated value). X5
      bills those lines. Needs from X5: the per-line role (A2) and the "on a live invoice" read (A7), so
      TIME-CLOCK's invoiced lock uses it and drops time_invoice_sources. Open point: where the billing rate on the
      line comes from. TIME-CLOCK says bindRatePlan, but that member refuses line tables
      (apply/billing-binding.ts:204-214) and allows one plan per record type (:230-236). OWNER QUESTION: is the
      labour billing rate a field the business keeps (on the worker, the customer or the work order) and copies
      to the line, or must it come from a rate plan? The first needs nothing new.
    Route 2, Billing usage: approved hours are metered use under a rate plan bound to the work order; Billing
      drafts the labour lines and X5 contributes only gathering. Needs from X5: the shared anchor rule in A9
      (Billing reaches RO-3 from RP-4 through a link). Needs from Billing: a use source over time entries. More
      new work, and parts and labour then arrive by two different suppliers.
    Either way, credit release is added once, in the core, in X5 slice 4 (credit side), for every supplier.
    Two doors to shape now so a direct feed stays possible later (A12):
    - Give bill.lines a kind ("relation" today). A strict object cannot widen later without changing the stored
      member; a tagged union can gain "feed" (lines supplied by another block) additively.
    - Define the supply key's last part as an opaque line key, not "the source line's record id".

C3. Answer: X5's two blocks can carry both parts and labour without a redesign, provided A2, A7, A9 and A12 land
    in slices 2-3. TIME-CLOCK slice 6 must be rewritten onto route 1 or route 2; as written it does not fit.

=====================================================================================================
D. ONE-WAY DOORS MISSING FROM §9
=====================================================================================================

D1. The generation id leads the supply key (A13).
D2. Relaxing the invoice's name and line-number fields to optional (§2.3) is a storage change for every invoice of
    that type, taken at activation.
D3. The earned-day rule chosen in A1, once invoices are issued under it.
D4. The whole-header fence versus named fields (A3): it decides which later edits to a work order are allowed.
D5. bill.lines as a plain object (A12): closes the door on any non-relation line source.
D6. The gathering link being written by the core and editable by people (A5).

=====================================================================================================
E. SLICE ORDER
=====================================================================================================

Slice 1 (Raise): buildable on main after A8. backLink on an existing target type needs LINK-LATER (A10).
Slice 2 (Bill): not buildable as written (A1, A2, A7). Buildable after them; no unbuilt dependency.
Slice 3 (Gather): depends on LINK-LATER for existing invoice types (A10) and on the shared anchor rule (A9), which
touches merged Billing code (bindRatePlan gains an optional key; Generate's draft choice changes). Critical: money.
Slice 4: pull the per-line role forward to slice 2. Credit side stays, and gains the credit release in C2.

OWNER RULINGS CHECK
Building blocks, not features: held (two generic members, no business word in code).
Each business declares its rules: held for gate, repeat, gathering; missing for the earned day (A1) and for what
may change on a source after billing (A3).
A person confirms money moves: held (bill and issue are humanRequired); Raise follows the target's create, which
is right since no money moves.
Plain sentences: held; fix B3.
