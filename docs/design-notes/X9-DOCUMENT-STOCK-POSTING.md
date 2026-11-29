# X9 · Stock posts from any declared document, against a cost object, at a frozen cost

Design note, cloud lane, 2026-11-29, docs only, from `origin/main` 3a4a20f. Read: CROSS-BUSINESS-GAPS (X9, owner Q1, Q2,
lane P), `notes/G12-DOCUMENT-POST`, DOCUMENT-POSTING (the `documentPosting` block and engine registry), ACCOUNTING-1,
ADR-0017 (no money on movements), ADR-0049, ADR-0060 (family origin), ADR-0067 (moving average), ADR-0093 §2,
`posting-kernel-guarantees.md`.

**Most general form (rule 17).** "When a declared document makes a declared lifecycle move, the inventory kernel posts,
in the same transaction, the stock effect its lines declare (issue, receive or reserve) at the document's stored
company and locations, tagged with a cost object the document names; a valued issue freezes its unit cost as a
separate immutable cost fact; the reverse move posts the exact mirror of what was posted; each posting emits a fact."
Unchanged users: parts issued to a work order (field repair, handyman: the van is a location, Q17), material to a
fabrication job, parts to a rental unit's repair (cost object = the unit), a kit assembled from components
(distribution), returns of unused parts. Owner Q1: inventory is the second posting engine; never reason-code
adjustments.

**Narrower on purpose (v1).** No ledger entry (that is X22, INVENTORY-POST-BIND; owner: no COGS in v1); no lots,
serials or FIFO (G14 deferred); one location per line; base units only, or a declared exact conversion.

## 1. Mechanism: inventory registers in the DOCUMENT-POSTING registry

- **Declaration.** The `documentPosting` block (v1 on main) with `engine: inventory`. Inventory's engine declaration
  names roles: header `company` (stored), `effectiveDate`, `costObject` (a to-one link, optional; the document itself
  when absent), `reverseFrom`/`reverseTo` (the move that mirrors); line `item`, `location`, `quantity` (exact
  decimal, base unit), `effect` (choice: issue, receive, reserve), `unit` (optional, needs a declared conversion).
- **Not the block's frozen-terminal rule.** DOCUMENT-POSTING requires `to` terminal. A job moves `in progress → done`
  and may reopen; X9 needs a posting on a NON-terminal move with a declared mirror. Proposed: the block gains
  `mode: 'terminal' | 'mirrored'`; `mirrored` requires a declared reverse transition and the same freeze guard on
  the lines in every state after `to` (question 1).
- **Family and identity.** New family `document_stock` with origin `companion` (ADR-0060): the transaction identity
  is derived `uuidv8(sha256(ns | capability | document_stock | familyId-of-the-declaration | sourceRecordId |
  postingOrdinal))`, where the ordinal counts completed post/mirror pairs, so post, mirror, post again are three
  distinct derived identities and a retry derives the same one.
- **Desired minus posted** (ADR-0093 §2 shape, as G12 uses it): on `to`, post the lines; on `reverseTo`, post the
  inverse of THIS document's stored live movements, read by derived identity, never recomputed from the lines.
- **Kernel guarantees reused unchanged:** stock-identity locks first after `BEGIN`; negative stock refused inside the
  transaction; seven-key same-instant tuple; forward-date and backdate bounds; period lock; read-back of every write;
  `posted_stock_balance` reconcile.
- **Lock order (appended).** Grant, policy epoch, document header FOR NO KEY UPDATE, lines FOR SHARE ascending, cost
  object FOR SHARE, then the kernel's order (stock identities ascending, request key, period lock), then the cost-fact
  counter. No kernel writer takes a document lock after a stock lock: no cycle. One kernel call per transaction.
- **Fact.** Each posting writes an outbox event `northstar.inventory:fact.document_stock_posted {document, ordinal,
  costObject, movements[]}` in the trust plane, consumable by G5 triggers and X22.

## 2. Valued cost without money on movements (ADR-0017 holds)

- Movements stay money-free. VALUATION (ADR-0067) gains a provider-written, append-only **cost fact**
  `inventory_issue_cost (company, movement_id, item, currency, unit_cost exact decimal 18,6, quantity, extended minor
  units, average_basis {through movement order key}, coverage: complete | partial | unknown)`, written in the posting
  transaction from the moving average at the issue's place in the frozen order, under the stock locks.
- **Frozen.** A later or backdated receipt never rewrites it. A recost is an explicit revaluation fact (slice 5),
  never an update. A mirror writes the negative of the stored cost, not today's average.
- **Unknown cost** (receipt without cost, ADR-0017's explicit absence): the fact records `unknown` and no extended
  amount; the job's cost view discloses "cost unknown for 12 m"; never 0.00.
- Owner Q2: offcuts are not valued; a cut issues the whole length.

## 3. Reserve

- `effect: reserve` writes a reservation against the document line (generalizing `reservation_balance` from sales
  order lines to any declared line), released at the line's issue, the document's reverse move or a cancel state
  declared terminal. A reservation never outlives a terminal state (a compile refusal when a terminal state has no
  release path).

## 4. Silent-harm risks (one discriminating red each)

1. **Double issue.** Job J-104 issues 12 m of steel tube at 8.40 = 100.80. A retry, a raced second `done`, or
   `done → reopen → done` without a mirror issues 24 m: on-hand short 12 m, job overcosted 100.80. Reds: derived
   identity + backstop unique index `(tenant, env, company, source_type, source_record, ordinal)` alone; the raced
   pair; a re-`done` after reopen posts only after the mirror and nets 12 m.
2. **Mirror that does not reverse.** Reopen recomputes from edited lines (now 10 m): returns 10 m, leaves 2 m lost and
   16.80 of cost on a reopened job. Red: mirror movements equal the stored ones negated, line by line.
3. **Cost drift.** Receipt 100 m at 8.00; issue 12 m costs 96.00; a receipt dated before the issue at 10.00 arrives;
   a re-derived average gives 9.00 and the job silently costs 108.00 after it was billed at cost + 20%. Red: the
   stored cost fact is unchanged after the backdated receipt.
4. **Wrong company or location.** Item tenant-shared; job in company B; a line names a van location of company A:
   stock leaves A for B's job. Red: every line location's company = the document's stored company, with the caller
   scoped to both.
5. **Unit slip.** A line of 12 ft read as 12 m: 12 m issued instead of 3.6576 m, 8.40 x 8.3424 = 70.08 over. Red: a
   non-base unit without a declared exact conversion refuses at compile; with one, the posted quantity is exact.
6. **Leaked reservation.** A cancelled job keeps 12 m reserved; available stock reads 12 m short until someone notices.
   Red: cancel releases; compile refuses a terminal state with no release.
7. **Unknown cost as zero.** A cost-plus invoice prices 12 m of uncosted stock at 0.00. Red: the fact is `unknown`
   and X5 refuses to generate a cost-based line from an `unknown` fact.

## 5. Build slices (lane P, after G12 s4 and X2; enter the posting kernel one after another)

| Slice | What the business gets | Numbers | Depends on |
| --- | --- | --- | --- |
| 1 · Issue on a terminal move, unvalued | A job's parts leave stock when it closes; quantity only; derived identity, backstop, fact | migration (family, backstop); kernel capability version bump (frozen contract) | DOCUMENT-POSTING s1, LINE-ROWS-1, G1 |
| 2 · Mirrored moves | Reopen returns exactly what was issued | operation reader rung provisional next free (block `mode`) | slice 1 |
| 3 · Frozen cost fact | Job cost per issue at average, unknown disclosed | migration (cost fact) | slice 1; VALUATION read model; ADR-0017/0067 amendment |
| 4 · Receive and reserve | Returns of unused parts at their issued cost; reserve on any line | migration (reservation family) | slices 2-3 |
| 5 · Customize member | `declareStockPosting`, drafter, evals (job parts; kit; negatives: "post value on the movement", foreign location) | no rung if gated | G2 registry |

## Questions for the design read

1. Extend the `documentPosting` block with `mode: mirrored` (non-terminal `to` plus a reverse move), or keep X9's job
   posting on a separate terminal "Parts issued" sub-document so the block stays terminal-only?
2. Is a cost fact owned by VALUATION in the posting transaction an amendment to ADR-0017 (movement-derived monetary
   artifact) or within ADR-0067's "registered source cost read model"? Proposed: a dated ADR-0067 amendment.
3. A return of unused parts: at the issue's frozen cost (proposed) or at the current average?
4. Kernel capability version: one bump for the new family, or one per slice that adds an effect?
5. Does negative-stock `allowWithFlag` apply to document issues, or should document issues always `reject`?
