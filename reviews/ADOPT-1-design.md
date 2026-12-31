Verdict: REVISE
a618a1fe7dc30c991d30d4989045aae6af756c4c

**For the owner.**
- The idea is right: an old paper enters whole, together with every paper that shares its money. I worked out groups of my own and pressed them; papers and account agreed to the cent after every later act.
- It goes back for one thing: the design does not say how your one yes becomes a yes for each paper, and the database as it is refuses one yes for two papers. As written, old payments and credits would also stay out in most companies.
- Three smaller things belong to later parts: a report that would go on calling an entered paper "not in the books", online payment that would refuse it, and old bills that would look as if they still had to be sent.
- The part about words can start now, without two of its rows.

RAN = pressed on PostgreSQL 16 in the sandbox at this commit (Node 22.24.0, not the pinned 22.22.2) with the trial's own harness; its step 2 gave the same answers. READ = in the code. RULE ZERO: one entry of the step catalogue, lists and a set, no page: no breach.

## Musts
**Must 1 (slice 1; changes N1 and N2). One yes, many papers: say how, and for which kinds.**
- RAN: a second paper under the same grant is refused: `open_item_post_dispositions_grant_id_key`. `open_item_carry_ins.grant_id` is UNIQUE too (0155). The design never names this.
- RAN: in a company where only the invoice and the bill have "Open bills at the start day", the payment, and so the whole group, is refused with "query returned no rows". `open_item_post_binding` finds an operation only where the company added `declareOpenItemCarryIn`. The form never offers that for a credit that names an invoice (READ `isBill`, `opening-bills.ts`). The trial declared it on all five types; the design does not say so.
- N2 stands in `open_item_verify_post`, which fires on `open_item_approval_grants` for named capabilities only. With a yes of another kind it never runs, and without it (RAN, three of three) a use put on just before the entry left papers 60.00, account 100.00, in silence.
- *Cure.* The design names: (a) the grant of each paper, made and used up in the group's transaction from the stored yes, or another key for both tables; and how a yes lives over many presses, as a grant ends after 15 minutes; (b) that N1 reads side, direction, fields and posting rule from the type's **issue** binding and asks for no carry-in declaration; (c) that N2 runs for every way in, best on the row of the disposition itself; (d) who may call N1, and that it asks in the database for the right to set up the books and to issue **each** kind in the group. Tests: a made-up payment type and a credit that names an invoice, neither declared; a person who may issue only one of two kinds. Control: `adopt-commit-check-not-asked`.

**Must 2 (slice 2 only). Readers that know `openItem.issue` alone.** The design names only those of `outstanding`.
- `ledger_posting_coverage` (0147). RAN: after the paper entered, and after its void, it still says "booksNotStarted: 1"; the tax report prints that as "Issued, but not in the books".
- `pay_stand` (0465:526) and the hosted card (0117:218, 715) READ: an entered paper counts as not booked, so asking for an online payment is refused. "A paper like any other" is then not true.
- Look at and answer in the record: 0443 (papers between own companies), 0273 (undoing an invoice and its slip together).
- *Cure:* each asks for the issue **or** the carry-in; the design lists them; a test for the first two.

**Must 3 (slice 4 only). Old bills without books look unsent.** `open_items_not_waiting` (0243) knows a bill of another program by `mode='create'` in `open_item_carry_ins`. A bill of N5 has no such row, and later enters as `adopt`, so it stands among those still to be sent. *Cure:* it also reads the new table of old numbers; a test before and after the books begin.

**Must 4 (slice 5 only). The rows on goods.** Those sentences (`component-registry.ts:5190-5226`) stand in the preview of Customize, which belongs to no one company, and the same text says "Closed books or inactive accounts hold the journal" and "Missing costs block posting". *Cure:* only "No journal entry is created." goes; what is told about a booking that is held or blocked stays.

## The seven questions
1. **Groups.** Total less live uses is what is open, and a use takes the same from one debit and one credit paper: so the sum is right as long as both ends are in. RAN, equal each time: 100 on 40, 30 and a 20 that was made void (-30.00), then each use off and each invoice void; a credit of 30 used for 20, its rest on a new invoice; 60 taken off one invoice and put on another, the first entering later by itself; two suppliers, each in a group of its own. READ: a merge is refused while anything is open, and a use needs one supplier, so no group spans two. A paper of 0.00 cannot enter and needs not; see should 3.
2. **Twice.** RAN: two presses, a cut (the trial's); the start does not move while a paper is in; after its void it moved to 1 December and another paper entered on 30 November, equal. RAN with the commit check: a use at the same moment, nine timings, both orders: one of the two was refused each time; where it was the entry (seven), the whole group then went in. READ: typed balances before, after or in part are held by `ledger_opening_plan`. A void while the yes waits changes the revision, so that group is left out; NOT CHECKED by a press, as N1 is not built.
3. **N1** touches "one entry or a plan" and the use of a yes: must 1. **N2** sound. **N3** keeps the order of locks (papers, then the books row); see should 1. **N4** sound with should 2. **N5** must 3. **Taking `adopt` out is safe:** no door ever led to it (READ), so no database has such a row by it. The word `adopt` must stay in the table and on new rows, because 0243 and 0399 tell the two apart by it.
4. **Void in no books.** No entry, so no report of the books and no income by money received counts it; nothing is used on it. The coverage read goes on counting it: must 2. The customer sees a void as ever. Pressing it: NOT CHECKED.
5. Must 2 and must 3. The aged list by day treats an entered paper that is made void rightly (READ `openItemsAt`).
6. A failed booking is still told, but for must 4. Missing in the table: the tax report (`tax-report.ts:212`) and the choice of a tax account (`tax-settings.ts:1161`), which a company without books that charges tax can open. Say what they say then, or that they are for who sets up the books.
7. **Start at once: slice 5**, without the row on old open bills (it waits for slice 4) and with must 4. Slice 1 after must 1 is cured; then 2. Then 3 and 4 side by side: they share no file. 4 comes after 5, for both change `open-item-capability-executor.ts` and `open-item-step-engines.ts`. Slice 2 needs a migration of its own that its row does not name (the plan, the kept yes, `ledger_start_stands`, `opening_bills_read`, must 2).

## Shoulds
1. (1) N3: the plan names its papers, and at commit each of them has its entry, as `ledger_mirrors_complete` does for undoing. The group is read again after its locks.
2. (1, 4) "Sales tax inside" is asked of the stored assessment, also of tax the company owes itself (`tax_owed_by_us`): that is on no total of the paper.
3. (2, 3) Papers of 0.00 and groups paid in full never enter, but `ledger_start_stands` counts them (RAN), so the set would hold itself back for good. Count only what has something open.
4. (2) "Or make it void" is offered for a paper dated inside the books, but N4 comes in slice 4. Move N4 up, or do not say it before.
5. (3) The set asks for its yes before the first day and the accounts exist. Say how the plan is worked out from the day that was typed.
6. (2) The trial's time grows with the papers already in: 2 s for the first 100, 63 s for the next 900. By that slope 10,000 take more than an hour (an estimate). Measure 5,000, and check the group after each group, the whole at the end.
7. (1) The older tests of `adopt` are three: also the taxed one of 10.00 in `open-item-carry-in.test.ts` and `document-sends-carried.test.ts`.

NOT CHECKED: the gateway and a browser, a real merge of two suppliers, tax inside, another currency beyond the trial, the time of 5,000 papers.
