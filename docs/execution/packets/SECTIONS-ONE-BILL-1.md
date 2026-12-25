# SECTIONS-ONE-BILL-1 — A job in sections: one draft, one press, one amount on order, one margin

Status: IN PROGRESS (design)
CI tier: pending full
Branch `packet/SECTIONS-ONE-BILL-1` from `packet/BATCH-270` at 50bda0f31, with `packet/PROOF-2` (ecbc34573: tests and lists only) merged, because this packet turns its TODAY WRONG tests of MAKE 11, 27, 28, 33. Critical: money and a migration (0308; 0304 on its branch). No permission, role, ledger account or tax rule.

## Design
**What exists.** Shares: `docgen-bill.ts:2004` picks the draft that holds this record's own lines, then the one another button of the SAME record filled (`openDraftsOf`). One press for many: `docgen-per-linked.ts` (MANY-MAKERS-1) makes a record for each linked one, `rows: []`, and leaves out one that has a live record. "Raised once": 0160 and 0274; a row is let go only when its record is archived. On order: `ordered-for-read.ts`, quantities only. Margin: three figures, `renderRecordProfitability` (posted), `record-invoiced.ts:116` ("Invoiced less cost") and `renderLabourCost` ("Margin after labour").

**(a) One draft for the sections of one job** (corrected by the orchestrator: not for the whole customer).
- Wrong: 2,400.00, 1,500.00 and 700.00 stand on three drafts.
- Cure: a press that bills in shares and finds no draft of its own record joins the oldest live draft of the same customer, currency, company and kind of bill that already bills a share of a record which belongs to the SAME record above. It says so. Two jobs of one customer keep two drafts; a record that belongs to nothing is billed as today. Never a draft that only a person, whole lines, time or a price rule filled; never an issued one.
- "Belongs to" (`record-above.ts`) is the owner's own design, the meaning BILLED-STANDS-1 uses: the record above has an action that waits for those that link to it, a press that makes something for each of them, or they are kept as agreed with it. A customer, machine or place that is merely named is none.
- Two people at once: one key that names that record above, taken after the record's own keys and before the drafts are read; a list of steps takes it with its other keys, in the same order (`step-locks.ts`).
- 2,400.00 + 1,500.00 = 3,900.00, + 700.00 = 4,600.00; pressed again 4,600.00; issued, receivable 4,600.00; void, each section is billed again once.
- Stays: whole lines and clocked time keep a draft for each record; every line keeps its own hold, share and deposit.

**(b) One press copies what the section's own button copies.**
- Wrong: 3 work orders with 0 tasks; after both are cancelled neither press works again.
- Cure: at the press the engine looks for the linked record's own button that makes the same type and copies lines, and copies those lines (and header values the press does not map itself) by the same code. A linked record whose own button would copy nothing is left out, by name, in the preview and in the result. Without such a button everything is as before. 3 sections with 2, 1 and 0 tasks: 2 work orders with 2 and 1.
- Cancelled is over: a raised record in a CANCELLED END (the rule of `bill-stages.ts`: no action leaves the stage, and the owner marked it as cancelled) no longer stands in the way, for this press, the record's own button and one per line. The database checks that itself in the live release (0308 restates `docgen_release_raised` and `docgen_restore_raised`). If a later design lets such a record leave that stage while another stands, that move is refused.
- Doors: page, assistant, a step of an action: all run this executor.

**(c) What is on order for a job, as an amount.**
- Wrong: "1 EA on order".
- Cure: "Ordered for this record" gets the column "Still to deliver or bill": the order line's own amount for the quantity that no issued supplier bill names yet, and one sum for each currency. 1 EA at 102.00: 102.00; a bill that names the order's line or its arrival: 0.00; that bill void: 102.00. Of a closed order only what came and is not billed counts; a draft order is not in the sum.
- Read with the person's own rights: whoever may not read the order's price or a kind of supplier bill reads "Not shown to you", never 0.

**(d) One margin.**
- Wrong: -127.00, 473.00 and -212.50 on one page.
- Cure: one table "Margin": billed, posted cost, labour, all cost, margin. 600.00 less (127.00 + 85.50 = 212.50) is 387.50; parts back 416.50. The posted figures stay above it without a margin of their own. Billed is what was invoiced from the record; where nothing bills that type it is the posted revenue.
- Hidden stays hidden: when the posted cost, the labour or the invoices are not shown to the person, or an hour has no rate, there is no margin, and one sentence says why. A record without billing and without pay rates shows what it shows today, to the byte.
- Stays: the table with linked records; no figure is stored or posted.
