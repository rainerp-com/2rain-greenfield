# Owner decisions, 2026-12-11

Two verbatim owner replies, recorded by docs packet OWNER-DECISIONS-2026-12-11. Sources: the owner-decision addenda
at the end of `docs/execution/reviews/<X>-design-read.md` on `packet/<X>` for GL-CLOSE-FX-DESIGN, MULTI-ENTITY-DESIGN,
INV-VALUATION-DESIGN, PROCURE-TO-PAY-DESIGN and INTEGRATIONS-DESIGN.

- **~03:03Z, "Yes, all as recommended"** (answering: "Do you approve converting foreign-currency amounts into Canadian
  dollars, and the other four calls?").
- **~03:06Z, "Yes, as recommended"** (answering: "Approve the purchasing and integrations calls as recommended?").

| #   | Decision                                                                                                        | Changes                                                                                                                                    | Recorded at                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Exchange rates and conversion to the company home currency (GL-CLOSE-FX D1)                                     | Owner ruling 2026-11-24 "currencies stay separate"; plan §2.3 "multi-currency"                                                             | ADR-0093 context line, §4 and §9 inline notes, 2026-12-11 amendment; ADR-0067 "no FX" note; LEDGER-REPORTS-1 X37 row; plan §2.3 |
| 2   | Stored FIFO cost layers                                                                                         | ADR-0067 "no kernel layers, no persisted value"                                                                                            | ADR-0067, 2026-12-11 amendment                                                                                                  |
| 3   | Work in progress and labour enter the books                                                                     | ADR-0093's 2026-11-29 amendment (inventory and cost of sales only); X22 neutral convert for records with labour or partial completion      | ADR-0093, 2026-12-11 amendment; X22 cross-lane addendum                                                                         |
| 4   | D4 count gains valued automatically; D5 bill-vs-receipt difference to purchase price variance                   | X22 "unpriced gain is held"; X22 v1 exact match; ADR-0093 2026-11-29 §3                                                                    | ADR-0067 and ADR-0093 2026-12-11 amendments; X22 table row, bill-match text, A11, A12, Q2 and Q3; X26 price variance            |
| 5   | Integrations D2/D3: mappings are connection-scoped, versioned, confirmed tenant data fenced to the release root | ADR-0080 "A release pins the contract and mapping versions" and "The compiler checks both ends of every mapping"; plan §10.4 rung 8, §12.3 | ADR-0080, 2026-12-11 amendment; plan §10.4, §12.3                                                                               |
| 6   | Purchasing: see below                                                                                           | R2 freeze; PROCURE-TO-PAY D5/D12                                                                                                           | `current-plan.md` R2 line; `loop-ux-plan.md` rule 4; this file                                                                  |

**Purchasing (decision 6), amending PROCURE-TO-PAY D5 and D12 ("the requester may never approve their own"; "self-approval
off").**

- The R2 freeze on supplier returns is lifted (plan N3-03, P2P-6). The rest of R2's parked set is unchanged.
- In a one-person company one person may approve a price difference (bill variance) and a payment run alone (X30's
  `requesterMayDecide`); every such self-approval is audited, naming the person. Nothing changes for a company with a second
  approver (PROCURE-TO-PAY D5/D12 stand there).
- A supplier return may reopen the order line for a replacement delivery: an option chosen on the return ("return for
  replacement" reopens, "return for credit" does not), which each business turns on. X31's "reopens that quantity" is annotated to
  match.

**Not approved here:** the permanent account-role names (purchase price variance, work in progress, labour applied,
production variance, inventory adjustment, the exchange gain and loss roles); the conversion rounding line uses the
existing, ratified `rounding_difference`. The owner ratifies the LEDGER-STARTER-3 table separately;
ADR-0093 door 2 and that merge gate stand. Accountant and lawyer questions recorded in the five reads stay open.

**Open, not answered by either reply.** Accountant: INV-VALUATION D3 (lots and serials under average cost), D5's
split for stock still on hand, D7 (work-in-progress relief on partial completion), D8 (overhead; labour rate wage-only
or burdened), the P&L placement of the new roles, and the other accountant items in the five reads. Lawyer: the
items in the INTEGRATIONS and MULTI-ENTITY reads.

**Orchestrator, not owner:** INTEGRATIONS D1 (where connection secrets live) was not in the owner's approval; it
rests on the orchestrator's GO ruling of 2026-12-11 and is recorded as such in ADR-0080.
