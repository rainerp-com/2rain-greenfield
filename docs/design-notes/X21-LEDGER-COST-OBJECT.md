# X21 · Ledger lines carry a cost-object dimension (job, unit)

Design note, cloud lane, 2026-11-29, docs only, from `origin/main` 3a4a20f. Read: CROSS-BUSINESS-GAPS (X21, owner Q13,
lane P), ADR-0093 §3-§4 and §11 (reserved `dimension_set_id`, storage check refuses non-null), ACCOUNTING-1 slices
1a-i to 1a-ii, `notes/G12-DOCUMENT-POST`, DOCUMENT-POSTING, X9 (this wave).

**Most general form (rule 17).** "A journal line may carry one immutable dimension set: a company-scoped, interned set
of (dimension, record) pairs, where each record is a live record of a type declared as a cost object; a posting rule
copies the set from a declared link on the source header or line onto the profit-and-loss legs it derives; a void or
mirror copies the stored set; a re-tag is a reclass entry, never an update." Unchanged users: job profitability
(fabrication, handyman, field repair), rental-unit cost and revenue (fleet repair as expense, Q13), route or trip
(logistics), project, department or class (any business, later dimensions). QBO maps a cost object to a class or a
customer:job (question 4).

**Narrower on purpose (v1).** One dimension kind, `costObject`; only P&L legs (revenue, expense, cost of sales, other)
carry it; control legs (receivable, payable, tax, cash) never do; no dimension budgets; no allocation rules (spreading
overhead over jobs is a manual reclass).

## 1. Storage (relaxes ADR-0093's reserved column under a dated amendment)

- `ledger_dimension_sets (tenant, environment, company, set_id, digest, members jsonb)`; members sorted
  `[{dimensionId, entityId, recordId}]`; unique `(tenant, environment, company, digest)`; written only by the
  ledger writer's definer (intern-or-reuse, ON CONFLICT on the digest); append-only, RLS forced, no grant.
- `ledger_lines.dimension_set_id`: the 1a-i storage check changes from "must be null" to "null, or a set of the
  line's company, and only on a line whose role's class is Revenue or Expense". The FK is composite with company,
  so a set of company A cannot attach to B's line at the storage level.
- **Membership check at write**, inside the writer under the existing lock order (after accounts FOR SHARE, before the
  balance upsert): each member record is live, of a type the release declares `costObject`, and its stored company
  equals the entry's (a tenant-shared type, such as a fleet unit used by two companies, is admitted and reported
  per entry company only). Refusal `ledger.costObjectInvalid`.
- **Balances.** Monthly balances stay per account. Per-dimension figures are a query over lines (index `(tenant,
  environment, company, dimension_set_id, accounting_date)`) in slice 1; a rebuildable projection with an
  in-transaction reconcile (the `posted_stock_balance` pattern) only if 1a-iv's query budget is exceeded.

## 2. Where the dimension comes from

- **Declaration.** A record type declares `costObject: true` (v6 key on the entity, add-only; a type may stop being
  one for new postings, never retroactively). Posting declarations gain an optional `costObject` role: a to-one link
  on the header (job on an invoice) or on the line (unit on a repair bill line); line wins over header.
- **G12 posting.** The counter legs per role are split by (role, cost object) before summing; the control and tax legs
  stay whole. Balance equalities of G12 §3 are unchanged (Σ counter legs still equals subtotal).
- **X22 / X9.** Stock-to-ledger postings take the X9 fact's `costObject`; this is what makes a job's material cost
  and its invoice revenue meet on one job line of the P&L.
- **Manual journals.** The draft line gains an optional cost-object picker (DOCUMENT-POSTING role, value class link).
- **Void / mirror.** Copies the stored `dimension_set_id` line by line (G12 §1's rule), never re-resolves the link.
- **Re-tag.** A reclass entry (ADR-0093 kind `reclass`): Cr old set, Dr new set, same account and amount, dated in an
  open period, confirmed; the source line is never changed.

## 3. Silent-harm risks (one discriminating red each)

1. **Half-tagged job.** Job J-104: invoice revenue 1,200.00 tagged; material 100.80 posted by X22 untagged; labour
   280.00 tagged. The job P&L shows margin 76.7% instead of 68.3%; quoted work repriced on a false margin. Reds: an
   X22 posting from a fact that names a cost object carries it; a job P&L view shows "untagged on this account" for
   the period beside the job figure, never silently omitting it.
2. **Void leaves a tag behind.** The invoice is voided after the job link was changed from J-104 to J-105; a re-resolved
   void credits J-105, so J-104 keeps +1,200.00 revenue and J-105 shows -1,200.00. Red: void lines' set = issue lines'
   set, after the link changed.
3. **Crossed company.** A job of company B tagged on A's entry: B's job report shows A's 1,200.00. Red: composite FK and
   the writer's membership check, with the caller scoped to both.
4. **Tagged control leg.** Receivable 1,356.00 tagged to J-104 makes the job's "balance" include tax and receivable;
   job revenue reads 1,356.00 instead of 1,200.00. Red: the storage check refuses a set on a non-P&L role.
5. **Silent re-tag.** An UPDATE moving 1,200.00 from J-104 to J-105 in a closed period changes a reported job result
   with no audit row. Red: lines stay append-only (the 0015-style trigger refuses UPDATE on `dimension_set_id`).
6. **Archived cost object.** J-104 archived; postings after archive tag a dead job, its revenue unseen in active job
   lists. Red: membership requires a live record at write; history keeps old sets readable.
7. **Split rounding.** An invoice line set split across two jobs by role does not re-round: each counter leg is the sum
   of its stored line amounts in minor units; Σ legs = subtotal (G12's equality, asserted with two cost objects).

## 4. Build slices (lane P, last: after X22; every slice edits the journal writer)

| Slice | What the business gets | Numbers | Depends on |
| --- | --- | --- | --- |
| 1 · Tag manual journals | A bookkeeper tags an expense to a job or unit; job P&L query | migration (sets table, check relaxed, index); ADR-0093 dated amendment | ACCOUNTING 1a-iv, DOCUMENT-POSTING s1 |
| 2 · Documents carry it | Invoices and bills (G12) split counter legs by cost object; voids copy | operation reader rung if the posting declaration key changes | G12 s4, slice 1 |
| 3 · Stock carries it | X22 stock postings tagged from X9 facts; job margin complete | none expected | X9 s3, X22 |
| 4 · Reclass | Re-tag by a confirmed reclass entry | none | slice 1 |
| 5 · Customize member | `markCostObject`, `addCostObjectRole`, drafter, evals (job; unit; negatives: tag receivable, other company's job) | no rung if gated | G2 registry |

## Questions for the design read

1. Relaxing the reserved column is a one-way door once the first tenant exists (ADR-0093 §11): is one set table with
   `{dimensionId, entityId, recordId}` members the shape to commit to now, for class, location and department later?
2. Should control legs ever carry a cost object (a job-level receivable for retainage, X8)? Proposed: no; X8 uses the
   open item's own link.
3. Per-dimension balances: query-only in v1 (proposed) or a reconciled projection from the start?
4. QBO: map a cost object to QBO class (one per company) or to customer:job? The connector mapping is a CONNECT-OUTBOUND
   decision, but the dimension set must carry enough to choose.
5. May a tenant-shared cost object (a fleet unit shared by two companies) be admitted, reported per company?
