# G12 · An issued open-item document posts to the ledger by declared rule

Design note, cloud lane, 2026-11-29, docs only, from `origin/main` d53d55e. Read: DOCUMENT-POSTING and 0079, ACCOUNTING-1,
ADR-0093 §2-§8, 0071/0074, OPEN-ITEM-1 and 0076, gap-discovery (G12), `packet/TAX-2`, `packet/BILLING-1-s3b`.

**Most general form (rule 17).** "When a declared open item is issued, the ledger receives, in the same transaction,
one balanced entry derived only from what the issue froze: the control leg for the item's direction, a counter leg per
declared line role, and one tax leg per issued component; a void posts the exact mirror of that entry." Unchanged
users: rental and distributor invoices, clinic charges, receivable credit notes and receipts, supplier bills and
supplier credit notes; they differ only in direction, side and the roles a tenant names. No engine or module is named.

**Not on main:** TAX-2 (component totals, floor 14, 0080: slice 2); BILLING-1-s3b (rental proof only); OPEN-ITEM-1-s3
(not pushed: tested on a fixture declaration until then); ACCOUNTING 1a-iii, the account map with qualifiers (slice 2).

## 1. Trigger: post inside the issue, mirror inside the void

- **Issue posts in its own transaction**, after the tax assessment and the number. An issued item is frozen (lines
  and figures), so its desired position (ADR-0093 §2) moves only at issue and void: posting there IS "desired minus
  posted", with no §5 trigger, consumer or hold queue (none on main). Apply and unapply post nothing.
- **Rejected: a durable follow-up** (§6's poster): without 1b-0's rung, the §5 trigger, the Unposted worklist and
  "posted through", a failed follow-up leaves an invoice with no receivable, unseen. A dated amendment (question 1).
- **Void posts the stored issue entry's lines with sides swapped**: same accounts, roles, qualifiers and minor units,
  read by the backstop key, never recomputed from the current map, roles or tax (the withdrawn assessment, E9, is not
  read). Dated on the void's business day, never the issue date; an issue that made no entry voids with none.
  **Credit notes** are their own credit-side items (OPEN-ITEM s2) and post at their own issue; applying one posts nothing.
- **Exactly once.** Three layers, each with a red: (a) the issue grant is consumed once and the state flip is a
  revision CAS (s1); (b) the ledger function refuses unless THIS record's issue (or void) grant was consumed in THIS
  transaction and the header now reads open (or void) at the new revision: `open_item_allocate_number`'s guard;
  (c) a new partial unique index, backstop to (a)-(b): `(tenant, environment, company, source_type_id, record_id,
  reason_code) WHERE entry_kind = 'posting' AND reason_code IN ('openItem.issue','openItem.void')`. A gateway retry
  replays the stored receipt and never re-enters SQL; a raced second issue waits on the header lock and sees `open`.
- **Authority.** A consequence of the issue, not a journal: no `journal_post` asked of the clerk; the function runs only
  behind guard (b); company is the item's STORED `legal_entity_id`, never the caller's or the policy scope's.
- **Lock order** (appended to OPEN-ITEM's and TAX-2's): grant, policy epoch, header FOR NO KEY UPDATE, tax codes and
  registrations FOR SHARE, the open-item number counter, then ADR-0093 §6's journal order (closed-through FOR SHARE,
  accounts ascending FOR SHARE, balances ascending, ledger counter last). No writer takes a ledger lock and then an
  open-item lock, so no cycle; one writer call per transaction (one currency per item), so R4 does not arise.

## 2. The posting rule as a declaration

A new optional v6 key `openItemPostings` (TAX-2's `documentTaxes` pattern: a separate entry naming the open item, emitted
only when declared). Entry: `{id, openItemEntityId, version, counterRole: {lineRoleFieldId?, defaultRoleId}}`.
Everything else is derived, so a tenant cannot mis-declare it:

| Leg | Side | Role | Amount (stored, frozen at issue) |
| --- | --- | --- | --- |
| Control | the item's `side` | `role.receivable` / `role.payable` from `direction` | header total (= grand total) |
| Counter, per role | opposite | each line's stored role field, else `defaultRoleId`; line-less item (receipt): `defaultRoleId` | Σ line amounts per role; entered amount |
| Output tax, per component | opposite | `role.tax_payable[component_id]` | component `tax` |
| Input tax recoverable | opposite | `role.tax_recoverable[component_id]` | component `recoverable` |
| Input tax not recoverable | opposite | each line's counter role, allocated (§3) | `tax - recoverable` |

- **Compile refusals** (beside `bindOpenItems`): no `openItems` entry for the type; a second posting entry; a counter
  role that is a control role or unknown; a line-less item with a line role field; a line role field that is not a text field
  of the item's own line entity; no document date role; a type also carrying a `documentPosting` block or (later) an
  `addPostingRule` with a control, revenue or tax leg (so double posting cannot compile). Class fit is checked at issue.
- **Dimensions** company only (counterparty, dimension set null). **Currency** the item's stored one, in
  `ledger_currencies`, equal to the assessment's (`openItemPost.currencyMismatch`). **Company** stored, = assessment's.
- **Accounts.** Role (+ qualifier) to account needs ACCOUNTING 1a-iii's map. Without it, slice 1 resolves "the one
  active account of that kind in the company" and refuses `ledger.unmappedRole` / `ledger.ambiguousRole`. That cannot
  serve tax: a CA-BC company's starter gives `2100 GST payable` and `2110 PST payable`, both kind `tax_payable`.
- **Customize (rule 12).** Member `declareOpenItemPosting` (add-only, stable ID, closed payload: target type, default
  role, optional "line chooses its account" which adds the line role field). Drafter description generated from the
  schema; targets are types with an `openItems` entry (OPEN-ITEM-1-s3 seam). Eval cases: rental invoice to revenue;
  receipt to undeposited funds; supplier bill to expense with recoverable GST; negatives: counter role = receivable,
  a second posting on one type, "post the subtotal and the lines" (refused: amounts are not declarable).

## 3. Balance and rounding: nothing is rounded here

- Every leg is an exact decimal stored at issue, converted once by `ledger_minor_units` (refuses a fraction, never
  rounds). Tax is TAX-2's component total, rounded once per component per document; the poster never re-rounds.
- **Balance is asserted before the writer**, under the header lock, by three equalities, each refusing by name:
  Σ live line amounts = stored subtotal; Σ component tax = stored tax total = assessment tax_total; subtotal + tax total
  = stored total = assessment grand_total; then control = Σ others in minor units (`openItemPost.unbalanced`).
- **Scale must equal the currency's exponent.** TAX-2 rounds at the item's scale (0-6). A CAD item at scale 4 issues
  tax 1.6667 the ledger must refuse; re-rounding to 1.67 posts a tax that was not issued. Issue refuses
  `openItemPost.scaleExceedsCurrency` before assessing.
- **Non-recoverable input tax** across lines of different roles (slice 3 only): largest remainder in minor units over
  the stored per-(line, component) `unrounded × (1 - recoverable%)`, ties by line ID, summing exactly to `tax -
  recoverable`. This is the poster's one computed split (ADR §4 allows only recognition): question 3.
- **The preview binds the entry**: Dr/Cr per account, digest in the grant, `openItemPost.previewChanged` at commit.

## 4. Periods, books start and back-dating

- Accounting date = the item's stored document date (the tax point is TAX-2's separate role). The writer accepts a
  civil date only for manual and opening; the migration admits it for `posting` with `reasonCode = openItem.issue`.
- **Closed period**: issue refuses `ledger.closedBooks` (the person changes the date or reopens), not ADR §8's hold
  with "post on the first open date", which needs the hold queue (question 2).
- **Books not started**: issue succeeds with no entry; the opening entry must cover every open item. **Dated before
  books start**: refuses `ledger.beforeBooksStart` (else it is in neither the opening entry nor the GL). A void of an
  item with no issue entry after books started refuses `openItemPost.voidBeforeBooks` until §8's opening rule (q. 4).
- Forward-dating (proposed): an issue dated after the tenant's business day refuses, as inventory does (ADR-0018).

## 5. Silent-harm risks (one discriminating red each)

1. **Double posting.** The rental invoice FN-000001, 210.00 rent + GST 10.50 + PST(BC) 14.70 = 235.20, posts
   Dr receivable 235.20 twice if a retry re-enters SQL, if Billing also posts revenue, or if a later `addPostingRule`
   on the type posts too: receivable overstated 235.20, revenue 210.00, tax payable 25.20 per invoice. Reds: the
   backstop index alone (remove layers a-b), the compile refusal of a second rule, a raced double issue.
2. **A void that does not fully reverse.** Recomputing the void from current data: the tenant remapped rental revenue
   from 4000 to 4050, so void debits 4050 and leaves 4000 at Cr 210.00 and 4050 at Dr 210.00; or the assessment is read
   as withdrawn (E9), so tax 0, and void reverses 210.00 of 235.20, leaving Dr receivable 25.20 and Cr GST/PST payable
   25.20 on a voided invoice: tax remitted on nothing. Red: the void's lines equal the issue's lines swapped, line by line.
3. **Wrong company.** Companies A and B in one tenant; a person scoped to both issues B's invoice from A's screen; an
   entry keyed by the caller's scope lands 235.20 of receivable in A while B's aging shows it. Red: entry company =
   stored item company = assessment company, with a caller scope of A.
4. **Posted tax differs from issued tax.** Three 0.10 lines at 5%: per-line rounding posts 0.03, the issue froze 0.02
   (one rounding of 0.015). Or scale 4: issued 1.6667, posted 1.67; over 10,000 invoices the GST account drifts from
   the GST return by 33.00. Reds: posted component minor units = stored component tax; the scale refusal.
5. **Unbalanced or balanced-but-wrong.** The trigger catches debits ≠ credits loudly; the silent form is a balanced
   wrong entry: control read from `balance` after the void's write (0.00) or revenue from subtotal and lines both.
   Reds: the three equalities, the receivable posted to a non-receivable Asset account (the writer checks only class
   for `posting` today, so receivable on `1000 Cash` passes: slice 1 tightens it to kind = role for posting entries).

## 6. Build slices (one lane, one after the other: they enter the posting kernel; also after INVENTORY-POST-BIND)

| Slice | What the business gets | Numbers | Depends on |
| --- | --- | --- | --- |
| 1 · Untaxed receivable posts | A rental or fee invoice, credit note or receipt with no tax posts at issue, voids by mirror; kind-uniqueness account resolution; key, guard, backstop, writer tightening (civil posting date, kind = role, control owner) | migration (provisional 0083: TAX-2 0080, BILLING-1-s3b 0082 reserved); operation floor provisional 15 (TAX-2 holds 14) | main only (0076, 0079); OPEN-ITEM s2 void (on main) |
| 2 · Taxed receivable posts | Output tax per component to `tax_payable[component]`; the three equalities; scale refusal; preview digest | migration if the map is new SQL; no new floor (the key's reader is 15) | TAX-2 merged; ACCOUNTING 1a-iii (map with qualifier) |
| 3 · Payables post | Supplier bills and credit notes; recoverable and allocated non-recoverable input tax | none expected | slice 2; question 3 |
| 4 · Customize member | `declareOpenItemPosting`, drafter description, eval cases; the rental loop end to end on a fresh tenant | no rung if the key gates on floor 15 (TAX-2's reasoning) | OPEN-ITEM-1-s3; BILLING-1-s3b for the rental proof |

Each slice: rule 24 controls per §5 item claimed; rule 21(c) proof listed in FIRST-TENANT-OWED.

## Questions for the design read

1. Same-transaction posting for open items, refusing instead of holding: accept as a dated ADR-0093 amendment, or must
   G12 wait for the §6 poster? (Recommend: accept; the poster later treats these entries as already-posted positions.)
2. Closed period at issue: refuse (recommended for G12) or ADR §8's "post on the first open date" confirmation?
3. Non-recoverable input tax across line roles: largest remainder in the poster, or should TAX-2 store a per-line
   non-recoverable amount so the poster only reads (keeping ADR §4's "one computed split")?
4. Items issued before books start: is the live opening rule (ADR §8) owed before slice 1, or is `voidBeforeBooks`
   acceptable until then? Does books start refuse while issued items have no entry and no opening coverage?
5. Entry shape: kind `posting` with `rule_id` = the declaration ID, `source_header_revision` = the post-transition
   revision and `source_line_set_version` = 0 (frozen at issue; the line-set digest in provenance), or a new entry kind?
6. Is an unapplied receipt receivable (as proposed) or `customer_credit*`? The latter needs a second control leg.
7. Should a blank line role on a billing-supplied line fall back to the default role silently, or refuse issue so a
   damage charge is never booked as rent?
