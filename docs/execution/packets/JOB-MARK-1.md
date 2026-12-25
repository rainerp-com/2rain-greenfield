# JOB-MARK-1 — A cost keeps its job: over months, and when part of the goods comes back

Status: BUILDING
CI tier: pending full
Branch `packet/JOB-MARK-1` from `packet/BATCH-270` b07ff7aaa. Critical: money, one migration (0304, the join renumbers). "Job" is any record type a company marks as one that collects costs: a repair, a hire, a project.

## Design
**1. A line that names a job and is spread over months** is refused today at Issue with `openItemPost.costObjectRole` (0294:95 gives the line the holding account, 0188:59 refuses a job on it). Cure: the schedule keeps the job, each month is booked on it.
- `ledger_recognition_schedule.cost_object`, written once at the issue. The schedule in the plan names it, so the person's yes covers it. The job is checked and held at the issue exactly as the writer does for any other line.
- `open_item_post_scheduled_plan`: the holding line goes without the job. `ledger_recognition_plan`: the cost or income side of a month is split by job; the holding side is not. The run hands that to the one writer. The undo already copies the marks of what it undoes; an early end is a run.
- Without a job every plan, digest and entry stays the same to the byte.
- Credit note on such an invoice: its lines must name the same job as all the months, else the job and the credit would drift apart; refused in words.
- It is small: one or two lines in each of five functions, all from their last text.

**2. Part of the goods from an archived job.** `stock_books_return_part` hands the writer new lines, so 0272:275 asks for the job as if a person had just chosen it. Cure in the writer: a job that is *copied* from what this entry continues is not asked again. The database proves the copy itself: for a month, from the schedule; for a part return, from the lines of the entry its goods went out with. A chosen job is refused as before.

**3. `ledger_read_cost_object_pl`** (0145:421): no caller outside tests (`ledger-dimensions`, `ledger-cost-objects`, `ledger-record-profitability`, `ledger-journal-core`). Written down only.

**Join.** T5 and T7A restate `open_item_post_preview` and the inner `open_item_post`; T7A also `open_item_post_claim_plan`, `_claimed`, `_credit_plan`, `_scheduled`; T4A `open_item_post_facts`. None restates a function of this packet: `platform.open_item_post` (0294), `open_item_post_scheduled_plan`, `ledger_recognition_plan`, `ledger_apply_recognition_run`, `ledger_write_entry`.
