# X21 · Which job or unit earned this income or incurred this expense?

Lane P design for the posting kernel, on `45f25fe3d` through migration 0089. Build order is G12/X2, X9, X22, then X21.
Owner Q13 charges an ordinary fleet repair to expense against the unit and leaves overhauls to a manual journal. See `origin/notes/CROSS-BUSINESS-GAPS:docs/design-notes/CROSS-BUSINESS-GAPS.md:61–75,114`.

**Rule 17.** A posting declaration may attribute a journal line to an immutable set of company-scoped record identities from its source, so independent postings can report against the same records and a reversal can reproduce the original attribution.
A fabricator can follow a job, a field repairer a work order, a rental shop a unit and a haulier a trip with the same declaration.
V1 admits one cost object per eligible line. It leaves overhead allocation, budgets, additional dimension kinds, valuation policy and QBO mapping to their respective designs.

## Identity and storage

Use the identity X9 freezes on an issue. Its meaning is (tenant, environment, stored company, canonical target entity ID, target record UUID).
Entity ID distinguishes a Job from a Unit even when their record UUIDs are identical. Names, document numbers, source relation IDs and ledger set IDs do not identify the object.
X9's working note at `481d6b379` gives the stock fact a `costObject` and allows the document itself as the source. Use the typed identity X9 actually lands, including that explicit self-reference. Verify the wire fields against its revision before build. See `origin/notes/X9-DOCUMENT-STOCK:docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md:22–25,42–53`.
X22 can post before sets exist. It must preserve the frozen identity or an unambiguous reference to that issue fact. For new postings X21 reads that fact in X22's existing writer. It neither follows today's work-order link nor generates a second journal for the issue.

Intern sets. A plain job UUID on each line loses the target type and would give a later dimension a second storage scheme. ADR-0093 §4 reserves one nullable UUID for the set. Its §9 admission currently permits company only. Amend both at build. See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:118–141,304–320`.

Give `platform.ledger_dimension_sets` a key (tenant_id, environment_id, company_id, set_id) and a unique constraint on the same scope plus canonical members.
Members are sorted by dimension ID, with one member per kind. V1 accepts exactly one member, `{dimensionId: 'costObject', entityId, recordId}`. An empty assignment is SQL NULL.
The definer inserts or reuses the row by exact members. Concurrent first use must return the same set ID. Force RLS, revoke table access, and reject update, delete and truncate as for journal lines.

Replace only `ledger_lines_dimension_set_reserved` with a nullable FK on (tenant_id, environment_id, company_id, dimension_set_id) to that key. A direct insert of B's valid set on A's otherwise valid line must fail that FK. Keep `ledger_lines_counterparty_reserved`.
On tagged inserts a storage trigger checks the stored role in `ledger_core_roles`. A SQL CHECK on the line cannot look up the class. The writer also checks the resolved account kind and role before accepting the line.
Allow classes `income` and `expense`. Control, separate tax, cash, inventory and fixed-asset legs carry NULL. Reject a tag supplied explicitly on an ineligible journal line. A header tag applies only to eligible legs.
See `db/migrations/0071_ledger_journal_core.sql:33–71,163–214,462–483` and the current writer in `db/migrations/0087_open_item_payable_posting.sql:42–73,88–105`.

## What the owner declares

Register each type once in an optional v6 `costObjects: [{entityId}]` list. Admit active, company-owned types with a released, company-scoped record read. Reuse X9's registration if it supplies one. A label change preserves identity and retirement ends new assignments.
A posting binds one optional `costObject` with a `scope` and a `relationId`. Choose either the header (one job for an invoice) or the document's own line (two units on one bill). Reject both, an unrelated line or a line binding on a line-less receipt.
Bind an active stored to-one relation by its canonical ID. Check source, target registration and company-scoped storage at compile and release load. The relation's requiredness decides whether a genuinely empty link may post unassigned.
The target type is fixed by that relation. A job journal and a unit journal can bind different relations. A declaration with a line source never fills in a missing value from the header.

For manual journals, add a separately versioned relation binding alongside the engine's scalar roles. Its current binder requires exactly the registered field keys and has no link value class.
See `packages/canonical-model/src/document-posting-schema.ts:16–29`, `document-posting.ts:31–42,214–258`, `document-posting-engines.ts:4–10` and `ledger-document-posting.ts:15–63` in the same directory.
For open items, extend the existing `openItemPostings` declaration and its compiled binding. Preserve its single posting owner, allowed counter roles and the payable inventory-role refusal. See `packages/canonical-model/src/open-item-schema.ts:63–69,118–129` and `open-item.ts:532–600`.

Compile and dispatch on the released declaration's presence. Testing `floor === X` for this feature fails as soon as another feature takes the next rung. A sibling item can raise it to 17 or higher without giving another item cost objects. Retained bindings without the member keep their original plan and digest bytes (class 2).
See `packages/canonical-model/src/open-item.ts:81–115,947–952`. Floor 15 has issue/v1. Mapped receivables at 16 and payables at 17 both use issue/v2.

## Posting and the amount the person confirms

The staged manual journal is already a document post. Read the declared link with the frozen Ready header/lines at the confirmed revision. Show the line's readable tag at confirmation and pass it with the resolved account to the single writer.
For example, a CAD 350.00 repair paid in cash debits expense 350.00 tagged Unit 17 and credits cash 350.00 untagged. If the accountant capitalizes a 2,000.00 overhaul by manual journal, the fixed-asset debit and cash credit are both untagged. Opening documents still refuse.
See `db/migrations/0079_ledger_document_post.sql:5–43,185–229` and its active X2 replacement `db/migrations/0088_document_transition_occurrence.sql:43–99`, which also records the state change.

G12's original issue summed by role and resolved one account per role. Mapped receivables add output tax by component. Payables fold frozen non-recoverable tax into each source line by line ID before grouping the counters.
See `origin/notes/G12-DOCUMENT-POST:docs/design-notes/G12-DOCUMENT-POST.md:39–51,68–81`, `db/migrations/0083_ledger_open_item_post.sql:248–271,288–305`, `0086_open_item_taxed_posting.sql:143–174,208–232` and `0087_open_item_payable_posting.sql:146–197,295–317` in that directory.

Resolve the default or stored role on every entered or supplied line. A line-less item uses its entered amount and can bind only the header. Group eligible counters by (role, canonical cost object or NULL), preserving qualifier and side. Keep the existing map lookup and its single-active-account fallback for unqualified roles.
For billing-supplied lines, carry the declared relation through the supplier and its revision fence. A required link missing from a supplied line refuses Issue. See `packages/postgres-provider/src/open-item-capability-executor.ts:1372–1382,1999–2017`.

One control leg carries the grand total. Each positive tax component retains its qualifier. Receivables credit the grouped net amounts on a debit-side invoice. A supplier bill debits base plus that line's non-recoverable tax. Credit notes reverse the sides.
For a CAD bill, both lines use expense account 6000. Unit 17 has 60.00 base plus 4.20 non-recoverable PST and Unit 23 has 40.00 plus 2.80. The clerk sees four rows.

| Account | Cost object | Debit CAD | Credit CAD |
| --- | --- | ---: | ---: |
| 6000 Expense | Unit 17 | 64.20 | |
| 6000 Expense | Unit 23 | 42.80 | |
| 1300 GST recoverable, GST qualifier | | 5.00 | |
| 2000 Payable | | | 112.00 |

The bases sum to 100.00, frozen tax to 12.00, and the journal to 112.00 on each side. For three 0.10 lines with 0.02 non-recoverable tax, use the stored pennies (1, 1, 0) on their original line IDs.
Keep the scale refusal, omit zero legs, and convert exact amounts with `ledger_minor_units`. Tax owns rounding and residual allocation. See `db/migrations/0079_ledger_document_post.sql:66–76`, `0085_document_tax_evidence.sql:60–87,152–165`, `0087_open_item_payable_posting.sql:138–141,157–178,224–230` and `test/postgres/open-item-payable-posting.test.ts:375–411`.

Use the same SQL plan for preview and Issue. Sort by role, qualifier and canonical member IDs in stable byte order, NULL last. Hash those identities with the account, side, currency, amount, map version and other existing plan fields. Intern only on the write.
Carry the same identity into the writer's accepted legs, journal input digest and persisted set FK. Set IDs allocated in a transaction and display labels stay out of the confirmation digest.
0089 decorates the plan's rows with account labels. Extend that read and the Record → Issue and AI approval rows with the authorized cost object. Keep the signed revision, line-set digest, total and posting digest.

Confirm recomputes under lock. Moving 64.20 to Unit 18 changes the posting digest although the total is still 112.00. A stale revision or line set can refuse earlier. A digest mismatch raises `openItemPost.previewChanged`. The transaction rolls back and the person reviews fresh rows.
See `db/migrations/0089_open_item_issue_review.sql:3–16`, `packages/postgres-provider/src/open-item-capability-executor.ts:1097–1143,1193–1204` and `docs/design-notes/G12-S4-POSTING-MEMBER.md:71–79`.

Void follows the issue disposition to the original entry. Extend the 0083 mirror builder to copy each stored set ID with account, role, qualifier, currency and amount in line order, swapping D/C. This also covers void under a retained release.
An archived unit, a retired declaration or a changed link cannot redirect a historical reversal. For a reversal the trusted adapter reads the scoped original set. It never accepts a historical set ID from the caller. X22 mirrors its stored ledger lines the same way.
See `db/migrations/0083_ledger_open_item_post.sql:234–246,273–286` and `0087_open_item_payable_posting.sql:53–70,238–248`. Apply/unapply do not call the journal (`packages/postgres-provider/src/open-item-capability-executor.ts:603–628`).

A re-tag is a confirmed, linked `reclass` entry in an open period. Reverse the original side on the old set and repeat it on the new one, same account and currency. Moving 25.00 of credited revenue means Dr old 25.00, Cr new 25.00.
Extend ADR-0093 §2's account reclass to cover this case. Pin source line, available amount, old/new identities and date in the grant. Use the writer's offset-bearing instant for `reclass` and show the resulting company business date. Lock the source before the journal and refuse a voided or already transferred amount. Before void, require a confirmed inverse for each outstanding transfer. Each operation makes one entry and both jobs then net to zero.
See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:68–72,210–214` and `db/migrations/0071_ledger_journal_core.sql:140–158,207–214`.

## Authority, locks and reads

For each fresh assignment resolve the target table and read permission from the pinned release. Match (trusted tenant, environment, entry's stored company, target UUID) on the live row. Require the caller's read of the source link and target in that company.
Check both in preview and inside the guarded write, including reuse of an existing set and X22 consumption under its authorized principal. A refused stock attribution leaves a visible posting failure. Definer privileges alone establish no record access. A foreign ID, unknown ID, archived target and denied target return the same status and byte-identical body, without an ID or label (class 1).
Only an authorized NULL link means unassigned. A withheld link/target refuses a new assignment. On historical reads the journal amount can remain visible while the cost object is withheld, with no ID, label or object-specific subtotal. See `packages/runtime/src/semantic-query-gateway.ts:136–141` and the exact scoped get in `packages/postgres-provider/src/engine-role-reader.ts:52–90` (class 4).

Keep R4's READ COMMITTED order and one writer call per transaction. Document Post takes grant, release pointer, policy epoch, header FOR NO KEY UPDATE, then the legal-entity master. Open-item Issue locks grant/pointer/epoch and header, assesses tax, fences supplied lines and allocates its number before entering the journal.
Within the journal take company/closed-through, map where used, then accounts ascending. Validate all distinct fresh targets FOR SHARE NOWAIT in (entity ID, record UUID) order. A target may itself be another writer's header. On contention roll back and retry the whole request.
Then intern sets in canonical member order, including missing keys, upsert balances in account order, and take the ledger entry counter last. Race opposite input orders and an archive against Post. Each new assignment must either commit with its target held live or roll back in full. No caller waits on a new source, stock or open-item lock from inside the ledger. Mirrors need no target locks.
See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:217–237`, `db/migrations/0076_open_items.sql:90–124`, `0087_open_item_payable_posting.sql:14–46,73–91,249–266` and `packages/postgres-provider/src/open-item-capability-executor.ts:1225–1262,1299–1317`.

Every path ends in `north_star_internal.ledger_write_entry`, which is private to the definers. Reject an unsolicited tag on an undeclared write. Generic CRUD has no journal table grant. A workflow may observe X2's transition or create an authorized draft. Unattended execution refuses a confirmation-class post. AI uses the same reviewed operation and grant as the person. Neither channel can submit a set ID or manufacture a mirror (class 6).
See `packages/postgres-provider/src/workflow-gateway.ts:286–306`, `packages/operations-agent/src/session.ts:1456–1457,2277–2279` and `packages/postgres-provider/src/ledger-capability-executor.ts:267–284`.

Today `ledger_read_lines` requires company journal-read, joins entries for accounting date and pages by (entry number, line number), at most 500 rows. It returns no dimension. `ledger_read_balances` returns monthly account totals. The SQL reader is exercised in `test/postgres/ledger-journal-core.test.ts:1272–1295,1320`. The generic grouped report reads module tables, so a job report needs a ledger-backed query. See `db/migrations/0071_ledger_journal_core.sql:416–460` and `packages/postgres-provider/src/grouped-report.ts:103–115`.
Add a governed cost-object P&L query over posted lines and entry dates, grouped by company, period, currency and readable identity. Sign income as credits less debits and expense as debits less credits. Include an explicit unassigned bucket for eligible NULL lines. Withhold incomplete breakdowns. Show historical coverage from cutover.
Index (tenant, environment, company, set ID, entry ID) on lines. Preserve the existing monthly account/currency totals and their reconciliation. A 350.00 debit attributed to Unit 17 changes the expense account by 350.00 exactly once. See `db/migrations/0071_ledger_journal_core.sql:189–205` and `0087_open_item_payable_posting.sql:73–83,105–121`.

## Serial build slices

Each row is one lane with one business outcome. All start after X22 lands. Numbers are provisional successive top + 1 on this branch (migration 0089, operation 17, query 8, surface 70). Recalculate after X9/X22 and at each merge.

| Lane | What a person can verify | New migration and released reader |
| --- | --- | --- |
| 1 · Manual repair | Declare Unit and its journal link, post 350.00, read Unit 17's expense. Ship the ADR amendment, sets, writer, storage guards and report together. | 0090. Operation 18 for the declared document binding. Query 9 for the new P&L read. |
| 2 · Stock issues | X22's next eligible 100.80 expense and its mirror use the exact X9 object. Prior untagged entries remain visible as unassigned until explicitly reclassified. | 0091 to carry X9's identity through X22's journal and mirror adapters. Operation 19 for its opt-in cost-object binding. |
| 3 · Invoices and bills | Declare the header or line relation in G12 Customize. Issue and void the 112.00 example from Record or the agent. Verify the two 6000 rows. | 0092 for facts, plan, review and legacy void. Operation 20 for cost-aware open-item bindings. Serve Issue review via that binding at existing query floors. |
| 4 · Corrections | Move 25.00 of posted revenue between jobs, read both sides and the source, undo it, then void. | 0093 for the guarded reclass operation and immutable source links. Operation 21 for the new binding. |

Ship each declaration's Customize/drafter and replay support with its first user. Pin type, scope and relation IDs. Existing pickers and review tables need no new surface term.
Raise only the projection families that emit a new contract. G12 s4 used the released Issue binding without taking its design note's proposed query 9. See `docs/execution/packets/G12-S4-POSTING-MEMBER.md:3–5`, `packages/canonical-model/src/reader-rungs.ts:156–196`, `booking.ts:26` and `workflows.ts:33` in that source directory.
For each slice, exercise an unchanged retained release, a mixed higher-floor release with an untagged sibling, and a preceding reader refusing the new binding by name. Carry the preceding-binary proof before first tenant.

## Silent harm and the change that must turn each check red

| Risk | One discriminating red |
| --- | --- |
| A multi-company clerk charges A's expense to B's unit. | Remove the target company predicate alone. Present B's readable unit on A's 350.00 entry and compare the entire refusal with an unknown UUID. Neither may post. |
| A withheld unit becomes “Unassigned”. | Coalesce a denied target read to NULL. With journal access only, the report must withhold the breakdown. The 350.00 must never appear as unassigned. |
| Tax pennies move between units in a balanced entry. | Group counters by role alone. Give one expense role three 0.10 lines with frozen tax of 0.01, 0.01, 0.00 on three units. Require debits of 0.11, 0.11, 0.10 and payable of 0.32. |
| Approval authorizes a different unit. | Omit just the member identity from the SQL plan hash. Submit the previous digest with otherwise current revision and line-set evidence after a tag-only edit. Require refusal and zero committed issue effects. |
| Stock expense and its mirror land on different jobs. | Re-resolve the mirror's tag from the document after its link moves. Post 100.80 to J-104, move the link to J-105, then mirror. Assert the same stored set and zero expense on each job. |
| A later reader changes an unrelated item's posting. | Select tagging by catalog floor alone. In one release put tagged and legacy items side by side. Compare the legacy item's accepted legs and digest with its untagged baseline at identical inputs. |
| The AI operator drops a second 6000 row. | Collapse its approval rows by account. The approved bill must show each named unit and amount and match the two persisted sets line for line. |

## Questions for the design read

1. What identity crosses the stock/books boundary? Adopt X9's company-scoped typed record identity and intern its canonical members in the ledger. Refuse tenant-shared targets in v1.
2. May a document bind both a job header and a unit line? Choose one source per declaration. This gives a blank optional line one meaning and makes a withheld link a visible refusal.
3. Which legs carry the tag on a taxed bill? Use income/expense only, including frozen non-recoverable tax on the line's own expense. Keep recoverable tax and the payable whole.
4. How should earlier stock costs enter a job report? Show the unassigned amount and cutover. Move attributable history by confirmed reclass in an open period. Preserve the posted entry and its exact mirror.
