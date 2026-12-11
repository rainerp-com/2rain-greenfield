GO — with the 24 amendments below. Wave 1 may start now; nothing in wave 1 touches the writer or a one-way door.

Read of origin/packet/REVREC-ASSETS-DESIGN @ 6e750e0b3 (2 docs files, 473 lines) on base TRAIN-3 c3910fd26. Read-only.
Siblings read: GL-CLOSE-FX-DESIGN 43255970e (pushed one minute after this note, so the note never saw it),
ACCT-DOC-POSTING-DESIGN 0b4f6f3ff, INV-VALUATION-DESIGN 2dd62ca90, MULTI-ENTITY-DESIGN 721e1b052, BOM-PLANNING-DESIGN
(packet record only), ACCOUNTING-STATUS-1 design read + ruling, ADR-0093, AGENTS.md, plan §10.6 and §12.9.

ANSWERS IN SHORT
(1) Generic: yes in shape (one schedule engine, users are data). Three duplications to remove: amendments 1, 2, 19.
(2) Invariants: the arithmetic is right (golden A, B, C, D and the declining-balance figures recomputed by hand, all
    correct). Five money defects in the text and several missing reds: amendments 3-14.
(3) Migrations: no tenant exists (ADR-0066), defaults mostly unchanged; two default changes to gate: amendments 15, 16.
(4) Split: not as parallel as claimed and two packets are over a day: amendments 17-20 and the waves below.
(5) Owner decisions: sensible except Q3 and Q4 as worded; accountant items listed at the end.
(6) Contradictions: GL-CLOSE-FX ACCRUE-1, starter chart v3, FX-1 home amounts, ACCT-DOC Q5: amendments 1, 2, 21, 22.

CITATIONS
Opened and correct: 0103:21-192 (writer), :36-38 (one call per transaction), :57-70 (civil date refused for
recognition), :73, :94-108, :194, :196-271, :218-225; 0071:33-71 (no depreciation or disposal role), :76-85, :122, :147,
:152-155, :181-184, :208-214, :218-230, :273-280; 0074:31-55, :321-342; 0093:307; 0094:269; ADR-0093 :25-29, :50,
:132-134, §6, §8; worker-scheduler.ts:6-35; D/bookkeeping has exactly definition, draft, reports, workspace (+index).
Not opened (existence checked only): 0036, 0059, 0072, 0073, 0075, 0079, 0097, 0102, 0114, 0115, BILLING-1-s3b,
BILLING-G8, ADR-0083:58, BILLING-RULES-DESIGN, RUNNING-CHARGE-1.

AMENDMENTS (each build packet carries the ones that name it)

Duplicates and shared pieces
1. SCHED-CORE-1 + GL-CLOSE-FX ACCRUE-1: GL-CLOSE-FX §4 M-ACCRUE defines `ledger_spread_schedules` posting kind
   `recognition` keyed (schedule, month). That is this engine built twice. SCHED-CORE-1 owns the only schedule tables;
   ACCRUE-1 drops its table and keeps accrual proposals only, as a consumer. Orchestrator records this in both packets.
2. ASSET-REGISTER-1 + INV-VALUATION P2 (LEDGER-STARTER-3) + FX-1: all three add core roles and two of them claim
   "starter chart v3". One packet (LEDGER-STARTER-3) adds every new role and the one v3 starter, with the pinned
   role-list test edited once. ASSET-REGISTER-1 loses its role and starter work and depends on that packet.
   The owner ratifies the three asset roles (Q2) in the same sitting as the stock and exchange roles.

Money defects in the design text
3. SCHED-CORE-1: the debit and credit are stated backwards for deferred revenue. §2 says every line posts
   "Dr to-role, Cr from-role" and the table puts deferred_revenue as from (Cr) and income as to (Dr). That debits
   revenue. Store `debit_role` and `credit_role` on the schedule explicitly (deferral: Dr deferred_revenue, Cr income;
   prepaid: Dr expense, Cr prepaid; depreciation: Dr expense, Cr accumulated). Pin the entry sides in golden A.
   Expected red: sides swapped on a liability-to-income schedule leaves deferred revenue 1,449.86 Cr, not 950.14 Cr.
4. SCHED-CORE-1: the writer's control-role refusal and the "role must be the account's own kind" check apply to kind
   `posting` only (0103:100-107). The new recognition branch must refuse a control account and a role that is not the
   account's kind, in the writer, not only in the schedule layer. One red each.
5. DEFREV-1: the schedule must spread the whole line (1,200.00 over 365 days) with the issue entry as its first
   posted amount. Spreading only the deferred rest (1,196.72 over 364 days) gives January 52.60 + 3.28 = 55.88, not
   the 55.89 the note promises and ADR-0093 §4 defines. Reword invariant 1 to "issue-day cumulative + schedule lines =
   line amount". Add this as a golden row and a red.
6. PREPAID-1, DEFREV-1, ASSET-REGISTER-1: the issue entry has one leg per role (0103:244-248 sums lines by role), so a
   per-line amount cannot be "read from the entry". Take each line's amount from the frozen line facts (base plus
   non-recoverable tax) and assert that the schedules of one document per role sum to that role's leg. Red: two
   fixed-asset lines on one bill.
7. SCHED-SPREAD-1: invariant 2's "excess cents sit at the end" is false. Oracle B, line 5 is 277.77 and line 2 is
   277.78. Keep: every equalPeriods line is floor(T/n) or floor(T/n)+1, cumulative exact, total exact. Pin all 36 lines.
8. SCHED-SPREAD-1 + ASSET-REGISTER-1: Recommended Q4 is "actual days" but oracles B and C assume whole months. Either
   golden B/C state "in service on the 1st" and a second golden covers a mid-month start, or Q4 changes (see owner
   items). Do not ship a test that contradicts the default.
9. SCHED-CORE-1: a zero-amount line cannot post (ledger amount must be > 0). It gets a stored `skipped` disposition
   so the "due" read and the run do not count it for ever.
10. SCHED-CORE-1 (tables) and a new packet SCHED-REVISE-1: no packet owns the §2.4 revision engine, yet DEFREV-1
   (credit, reverse recognition) and ASSET-DISPOSE-1 (catch-up, added cost) both need it. Also the table checks refuse
   it: `amount_minor >= 0` and `posted_total <= total` both break on a catch-down, and a credit note has already
   spent its transaction's one writer call, so posted exceeds total between two transactions. Give catch-down a
   direction column, define the in-between state by name, and resume after a crash. Reds: revision loses a cent;
   catch-down posted twice; credit larger than the deferred rest.
11. ASSET-REGISTER-1 + ASSET-DISPOSE-1: "engine-only like a control role" contradicts the note itself. The
   control check admits only customer and supplier (0071:37-38) and control accounts refuse kind `opening`
   (0103:94-95), but §5 enters opening accumulated depreciation by the opening journal. Rule it: manual journals
   refused, opening allowed, and name the disposal entry's kind, date basis and provenance (kind `posting` refuses a
   civil date and a control account today, 0103:66-67, :102-107). The asset state list also needs `disposing`.
12. SCHED-RUN-1: one 15-minute grant covers many later worker postings. The run stores the release and fence it was
   confirmed under; a line holds by name if the release changed. A run can be cancelled; a cancelled run posts nothing.
13. SCHED-CORE-1: C3 is not a discriminating red. With the postings key dropped, the schedule row lock and the
   ledger posting key still stop a same-date race. The path only that key protects is "post on first open day"
   (different accounting date, so the ledger key does not collide). Race that path.
14. Reds missing, add: run completeness (posted + held + skipped = digest) in SCHED-RUN-1; stored lines recomputed
   from inputs differ (the nightly verifier) in SCHED-CORE-1; reconciliation in SCHED-READS-1. Invariant 5 is exact
   only for accumulated depreciation. For deferred revenue and prepaid, manual journals are allowed, so state it as a
   shown difference, never as an invariant.

Defaults and existing companies
15. PREPAID-1: today a bill line may debit prepaid_expense with nothing else (0103:223-225). The new "refuse without
   an expense role and cover period" applies only where the binding declares a schedule source. Red: an existing
   prepaid bill line still issues unchanged.
16. ASSET-REGISTER-1: companies on starter v1 or v2 have no accounts for the new roles. Place in service holds as
   "unmapped role" with a named step that adds the accounts (the assistant can prepare it). Nothing auto-creates accounts.

Split, parallel claims, size
17. All packets: "6 may run beside 4" is not supported. Every packet here adds Books operations and a migration, so
   they land one after the other on the mount chain (ACCOUNTING-STATUS amendment 16, AGENTS §3). Packets that replace
   `ledger_write_entry` or `open_item_post_plan` also queue with the other designs:
   - writer: SCHED-CORE-1, ASSET-DISPOSE-1, FX-1, REVERSE-1, FX-3, FX-4, ME-3, ME-5, INV P3-P7, P9, P11, P14.
   - open-item plan: PREPAID-1, DEFREV-1, ACCT-DOC S1, S2, FX-3, INV P14.
   - core roles and starter: amendment 2.
   - Books `definition.ts` and `capability-children.ts`: every packet here plus CLOSE-1, RECUR-1, BUDGET-1.
18. SCHED-RUN-1 is over a day. Split: SCHED-RUN-1 (run, worker, digest, resume, `ledger_schedule_due`) and
   SCHED-READS-1 (roll-forward, reconciliation, register reads, assistant listDue / proposeRun / explainLine).
19. DEFREV-1 is over a day. Split out SCHED-SOURCE-1: the `declareScheduleSource` Customize member, its form and its
   drafter kind. It also carries the create-by-hand schedule so a tenant type can use the engine before DEFREV-1.
   The asset is one declared record type that Customize extends; the platform tables hold book facts keyed by that
   record. No second list or form is built for assets.
20. CCA-1: the pure pool arithmetic, catalog tables and oracle D can start in wave 1. The step that reads the
   register waits for ASSET-REGISTER-1. CCA-1 must cover or refuse by name: classes with their own rules (one
   vehicle per class with a cost cap, straight-line classes), so a wrong class never computes silently.

Seams with the other designs
21. SCHED-CORE-1 / FX-1 (whichever lands second): FX-1 gives every line a home amount rounded half-even per line.
   Schedule lines of a foreign-currency source must carry the source entry's rate and take home amounts as
   differences of a floored home cumulative, so they sum exactly to the deferred credit's home amount. Red: twelve
   lines leave one home cent in deferred revenue.
22. PREPAID-1, ASSET-REGISTER-1 / ACCT-DOC S2: ACCT-DOC Q5 posts v1 bills to a "Purchases" expense role. S2 must
   allow prepaid_expense and fixed_asset as line roles, with cover-period and expense-role fields, or neither
   feature is reachable from the built-in bill.
23. SCHED-RUN-1 / CLOSE-2: `ledger_schedule_due` registers as a CLOSE-2 readiness check; close is not edited.
   GL-CLOSE-FX D8 keeps one closed-through date, so `ledger_period_ends` stays a plain calendar-month function.
   Q1 becomes an owner setting, "Month-end postings: confirm each run (Recommended) / post automatically", built on
   the same worker path as REVERSE-1's automatic reversal (GL-CLOSE-FX D9). One mechanism, not two.
24. All packets: ACCOUNTING-STATUS amendment 17 is absent from the note. Each packet lists its operations in
   `capability-children.ts`, marks every posting step humanRequired, and puts any limit on the assistant in an owner
   setting with a Recommended preset. SCHED-SOURCE-1 and ASSET-REGISTER-1 add to the first-party model, so they
   record discovery steps 48-50 before and after: CI is at 47 s and 88 s against the 90 s limit (COMPILE-PERF-1),
   and the limit is not raised. Compliance is not verified by this read. Records stay under 80 lines.

CORRECTED BUILD ORDER
Wave 1 (start now, in parallel): SCHED-SPREAD-1 · CCA-1 pure part (amendment 20) · LEDGER-STARTER-3 with the three
  asset roles (amendment 2; needs the owner's yes on Q2 because role IDs are permanent).
Wave 2 (writer queue, one at a time): SCHED-CORE-1.
Wave 3: SCHED-RUN-1, then in parallel SCHED-READS-1 and SCHED-SOURCE-1 (they land serially).
Wave 4: SCHED-REVISE-1, then ASSET-REGISTER-1.
Wave 5 (queued, one at a time): PREPAID-1 after ACCT-DOC S2 · DEFREV-1 after ACCT-DOC S1 and SCHED-REVISE-1 ·
  ASSET-DISPOSE-1 after ASSET-REGISTER-1 and SCHED-REVISE-1.
Wave 6: REVREC-EVENTS-1 · CCA-1 register step.
Twelve packets, about nine lane-days on the serial path. The one-week target holds only if the writer queue in
amendment 17 is scheduled across all four designs by the orchestrator; it does not hold on this design's own table.

OWNER DECISIONS
Sensible as recommended: Q1 (as a setting, amendment 23), Q2, Q5, Q6, Q8, Q9.
Change: Q3 to "no manual journals, opening balances allowed" (amendment 11).
Ask your accountant before the build pins them:
- Q4: actual days in the first and last month is unusual for depreciation; most small-business books use full
  month or half year. Also the declining-balance formula compounds monthly, so "30% a year" writes off 26.2% in
  year one. The usual method applies the yearly rate to the opening value and divides by twelve.
- Q7 and all of CCA: classes, rates, first-year factors and their date ranges, short-year proration, and that the
  claimed amount is optional. The note rightly states no rate as law.
- Q5: prospective change of estimate, and the catch-down on a credit note.
- §5's statement that GST/PST on an invoice billed in advance is due at the invoice's tax point, not as revenue is
  recognised; and whether non-recoverable PST belongs in the prepaid and asset cost.
No lawyer item found.

FOR THE OWNER
1. The design is right in the main: one engine spreads money over time and serves deferred revenue, prepaid costs, depreciation and milestones; the worked figures add up to the cent.
2. Building can start today on the calculation piece and the tax-depreciation calculation; the pieces that write to the books must queue behind each other and behind the other accounting designs.
3. Two other designs written tonight build parts of this twice (a second spreading table, a second "chart version 3"); each must be built once, and one sentence had deferred revenue's debit and credit the wrong way round, now fixed by amendment 3.
4. You decide one permanent thing (three new account types for depreciation and asset sales), and your accountant should confirm the depreciation month rule, the declining-balance formula and every CCA rate before those are pinned.

## Orchestrator ruling (2026-12-11)
GO. All 24 amendments adopted. Owner direction: progress first; owner accepts recommendations; accountant confirms tax and depreciation points before the first customer.
- Q1, Q2, Q5, Q6, Q8, Q9 as recommended. Q3 changed per amendment 11 (no manual journals; opening balances allowed).
- Q4 / amendment 8: full-month convention (month of acquisition counts whole, month of disposal none) and declining balance as yearly rate x opening value / 12; both owner settings; oracles B and C stand on whole months. Accountant to confirm.
- Q7 / CCA: rates, classes, first-year factors and date ranges are data rows marked "accountant to confirm", never stated as law; claimed amount optional.
- LEDGER-STARTER-3 (new permanent role IDs) waits until INV-VALUATION and GL-CLOSE-FX reads are in, so one packet adds every role once; the owner is asked once with the full list.
- Amendment 17 writer queue: the orchestrator schedules one global queue across ACCT-DOC, GL-CLOSE-FX, INV-VALUATION, PROCURE-TO-PAY and this design after all reads are in (cross-design reconciliation read).
- Wave 1 launched now: SCHED-SPREAD-1, CCA-1 (pure part, amendment 20). Base origin/packet/TRAIN-3.
