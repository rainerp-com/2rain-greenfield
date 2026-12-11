**GO** — for ME-5..ME-8 with amendments 21-36 below. The owner table (§1) stands and no ruled FX amendment is contradicted. Three amendments need an orchestrator ruling before the packet they name starts: 23 and 28 add to FX packets that already have a GO, and 33 narrows gate c.

Read of `origin/packet/MULTI-ENTITY-DESIGN` @ `8f8582d4b` (docs only), by `git show` only. I also read ME-1a's `0141_ledger_home_currency.sql` and the ACCT-DOC-POSTING read.

Not verified: any FX-1/FX-3b/FX-4 code (none exists), X5-DOCGEN-2/3 content, ADR-0093 and plan text, whether the Bank of Canada fixture carries CAD→USD rows, and the report-budget arithmetic behind amendment 30.

## Checks

**1. One owner each: holds, with one leak and one gap.**
- Home currency is ME-1a, conversion FX-1, rates FX-RATES, revaluation FX-4, translation ME-8. There is no second column, table or converter.
- **Leak:** the monthly average has ME-8 selecting rate rows itself (scope fallback, which revision, staleness, part months). That is a second rate lookup (amendment 28).
- **Gap:** ME-1a leaves `home_currency` NULL with `home_currency_owed` for a company that already has two currencies. The addendum has no refusal for such a company (amendment 21).

**2. Mirrors in two currencies: the issue posts correctly; four things do not.**
- **a. Wrong red.** The §2.7 red contradicts §2.4 and FX invariant I3: B's home is USD and D is USD, so B's rate is 1, not 1.36. There is no red for the other direction, where D is A's home and B converts (amendment 25).
- **b. Refusal too narrow.** Before FX-3b the refusal covers only D ≠ B's home. D = B's home ≠ A's home is a foreign-currency issue in A with no rate freeze yet (amendment 24).
- **c. Month-end revaluation breaks the elimination.** FX-4 posts home-only lines per account total, untagged, so the "revaluation current" gate in §4 guarantees a mismatch instead of removing it (amendment 23).
  - Two home currencies: A (CAD) holds USD 1,000.00 from B (USD), issued at 1.35, closing 1.40. A's affiliate account has tagged Dr 1,350.00 plus untagged revaluation Dr 50.00. B's payable translates to Cr 1,400.00, tagged.
  - Elimination removes 1,350.00 against 1,400.00. That leaves "Intercompany difference: exchange" 50.00 and a 50.00 stub in Due from affiliates, every month end until settlement.
  - Same home currency (ME-7): A and B both CAD, USD 1,000.00 loan at 1.35 and 1.36, closing 1.40. Residual 10.00, stubs 50.00 and 40.00.
- **d. Settlement lines.** §2.5 does not say the settlement's control line carries the tag. If it does not, both affiliate accounts keep an untagged balance for ever after payment (amendment 22).

**3. No pair eliminated twice: holds.**
- Unordered pair, once, with a three-company red and an ordered-loop red.
- Remaining holes: ME-8 could eliminate again on top of ME-7, and a mid-month as-of date reads the monthly projection plus edge-day lines (amendment 27).
- Not stated: how the residual splits between the two rows, which statement each row sits on, and that the consolidated balance sheet still balances (amendment 26).

**4. Non-recoverable tax: fixed.**
- A: Dr affiliate 1,070.00 tagged, Cr revenue 1,000.00 tagged, Cr PST payable 70.00 untagged.
- B: Dr expense 1,000.00 tagged, Dr expense 70.00 untagged, Cr affiliate 1,070.00 tagged.
- Tagged lines net to 0.00 and group expense is 70.00. Recoverable GST nets the same way.
- Owed: a partly recoverable case in the red. The split and its red stay on ME-5, as ME amendment 13 ruled.

**5. Amendment 20 gates.**

| Gate | State |
| --- | --- |
| Owner answer on FX D1 | Met |
| FX-1 landed on ME-1a's column | Scheduled (ME-1a built, FX-1 behind REVERSE-1) |
| Accountant: D9 and mirror tax | Open; the addendum narrows it from all of ME-5..8 to ME-8 and ME-6b, which changes a ruled gate (amendment 33) |
| One line recording intercompany and consolidation in scope | Unscheduled; "a docs lane" has no name (amendment 34) |
| Addendum read | This note |
| Added gates f, g, h | Correct, and consistent with the ACCT-DOC ruling (statements mount after S2 and a zero S0 count) |

**6. Waves: consistent with the FX waves in content, not in form.**
- Two chains are given, not one order for the one slot (amendment 35).
- ME-6a omits ME-1b, the representing-party link it reads the target company from.
- The chain line "ME-6b → FX-3b" contradicts §2.7's either-order rule and would park FX-3b behind the accountant's tax answer.
- Under the v1 currency limit, every cross-currency pair leaves one side holding a non-home balance, so ME-8 withholds every such group until FX-4 lands (amendment 32).

## Amendments (numbering continues the ME read's 1-20)

**ME-5 IC-TAG**

21. A company whose home currency is unset cannot enter a relationship, be a mirror side, or be in a consolidation scope. Refuse by name, with a red each. ME-6a, ME-7 and ME-8 carry the same refusal.
22. State the tag rule once, in ME-5.
    - Every control-account line of any open-item entry (issue, payment, credit, apply, void) whose party represents a company in an active relationship is tagged.
    - Income and expense lines of the mirrored net are tagged; tax lines and FX gain/loss lines are not.
    - ME-5 keeps the open-item plan's tagging, the PST split and its red (ME amendment 13, unchanged), so no document can post untagged between ME-6a and ME-6b. ME-5 therefore also lands after ME-1b.
    - Red, carried by ME-6b: both sides settled → the pair's tagged lines net to 0.00 on Due from and Due to affiliates.

**FX-4 (needs a ruling)**

23. On an account holding tagged balances, the revaluation entry carries one tagged home-only line per counterparty and one untagged line for the remainder.
    - The account total is unchanged to the cent, so FX amendment 23's tie-out and I11 hold as ruled.
    - With several counterparties the rounded pieces can miss the account figure by a cent. When the account has no untagged balance, that cent goes to the largest tagged piece (lowest company id on a tie), never to an untagged stub. Red with two counterparties on one account.
    - The next-day reversal copies the tags.
    - FX-4 lands after ME-5, so it carries the red: the two cases in check 2c show affiliates 0.00, both difference rows 0.00 and no stub.
    - That 0.00 assumes A's revaluation rate and the parent's closing rate are the same row. Where company-scoped rates differ, the gap shows in the exchange row and the report names both row IDs.
    - The alternative (ME-8 re-derives from D totals at the closing rate) breaks §1's "ME never re-converts"; not recommended.

**ME-6b IC-MIRROR-CONFIRM**

24. Until FX-3b lifts it, refuse unless D = A's home = B's home (`intercompany.currencyUnsupported`), not only when D ≠ B's home.
25. Correct the §2.7 red and add the opposite one.
    - Corrected: A CAD, B USD, D = USD 1,000.00 → A at 1.35 posts 1,350.00 CAD home; B is at rate 1 and posts 1,000.00 USD.
    - Added: D = CAD 1,350.00, B converts at a CAD→USD row in B's own scope, per line half-even with FX-1's rounding line, tax component home amounts stored.
    - No CAD→USD row refuses; an inverse is never derived, just as a cross rate is not.
    - Whichever of ME-6b and FX-3b lands second carries both reds.

**ME-7 CONSOLIDATE**

26. Residual rule with no conversion: per pair and per D currency, if the two D totals differ the whole residual of that currency is the amount row; if they agree it is the exchange row.
    - The P&L shows the residual of tagged income and expense lines for the period.
    - The balance sheet shows the residual of tagged balance-sheet lines plus the cumulative P&L residual.
    - Reds: consolidated trial balance debits = credits and balance sheet assets = liabilities + equity, to the cent, with both rows non-zero.
27. One elimination function.
    - A mid-month as-of date must not count a line in both the monthly projection and the edge-day lines (red).
    - If a company holds non-home tagged balances and the as-of date is not a period end with revaluation current, refuse by name instead of showing a false exchange difference.

**ME-8 CONSOLIDATE-FX (28 also names FX-RATES and needs a ruling)**

28. Row selection for the average lives in FX-RATES' lookup; ME-8 reads no rate table directly.
    - The average uses the latest revision of each date.
    - A part month averages through the as-of date.
    - A finished month whose newest row is older than the staleness setting before month end refuses.
    - Red: a corrected day is not counted twice.
29. Rounding grain, stated in the ADR text with the half-even rule.
    - P&L translates per (company, account, month) and is rounded once there. Every longer period and retained earnings are sums of those cells, so a year equals its months.
    - Balance sheet translates per (company, account, counterparty or none), so an eliminated amount is itself a rounded cell and removing it leaves no cent behind.
30. Retained earnings needs every prior month. Measure the horizon against the LEDGER-REPORTS-1 budget for three companies and state it in the record. Under five years is a STOP for a ruling on a rebuildable translated-earnings projection.
31. The CTA oracle as written is the plug restated. Keep it, built from raw ledger lines and rate rows (not the projection), and add two checks.
    - The O5 fixture's CTA as a pinned hand-computed figure.
    - The rate-movement form (opening net assets × rate change + each month's earnings × (closing − average)), agreeing within half a minor unit per rounded row.
32. ME-8 reuses ME-7's elimination after translation; re-run MR-10 with three companies in two currencies. Build may overlap FX-4; it is mounted for people only after FX-4 has landed.

**Orchestrator**

33. Record gate c's narrowing as a ruling change: D9 holds ME-8 only, mirror tax holds ME-6b only. ME-7 may ship with the exchange row placed provisionally in equity and labelled as such.
34. Name the docs packet that carries the ADR-0093/D1 amendment, the ADR-0093 line-shape change, the in-scope line (gate d) and the translation rounding rules. It lands before FX-1 and before ME-5.
35. One order for the one slot (below). ME-6a also waits for ME-1b. FX-3b never waits for ME-6b.
36. Add three questions to the accountant's list.
    - Is an exchange gain on an intercompany balance kept in group profit?
    - Which rate applies to the opening equity of a company that joins with history?
    - Are combined figures that move when a past rate is corrected acceptable?

## Corrected waves

One writer queue (`ledger_write_entry`, the balance trigger, `open_item_post`); INV-VALUATION and REVREC packets are slotted by the orchestrator:

ME-3a → ACCT-DOC-CORE → REVERSE-1 → ME-3b → FX-1 → ME-5 → FX-3a → ACCT-DOC-RECEIVABLES → ACCT-DOC-PAYABLES → ME-6a → ME-6b → FX-3b → FX-4

- **Fixed:** REVERSE-1 before FX-1; FX-1 after ME-1a lands; ME-5 after FX-1; ME-6a after PAYABLES; FX-4 last.
- **Free:** FX-1, ME-5 and FX-3a against RECEIVABLES/PAYABLES (FX-3a needs only FX-1 and REVERSE-1); ME-6b against FX-3b (the second carries the two-currency reds).

| ME wave | Packet | Lands after | Beside FX wave | Gates |
| --- | --- | --- | --- | --- |
| 3 | ME-5 IC-TAG (tag, plan tagging, PST split, projection, manual IC journals) | FX-1, ME-1a, ME-1b, ME-3a, docs packet (34) | end of W2 | a, b, d, e |
| 4 | ME-6a IC-MIRROR-DECLARE | ME-5, ME-1b, ME-2a, ACCT-DOC-PAYABLES, X5-DOCGEN-2 and the built-in target read | W3 | + f, g |
| 4 | ME-6b IC-MIRROR-CONFIRM (one currency) | ME-6a | W3-W4 | + c (tax) |
| 5 | FX-3b (two-currency unlock, unless ME-6b is second) | FX-2, FX-3a, PAYABLES, ACCT-TAX-RETURN-1 | W4 | FX gates |
| 5 | ME-7 CONSOLIDATE (one home currency) | ME-6b, FX-READ, ACCT-STATEMENTS-1 | W4 | + h to mount |
| 6 | FX-4 with amendment 23 | FX-3b, CLOSE-2, FX-READ, ME-5 | W5 | ruling on 23 |
| 6 | ME-8 CONSOLIDATE-FX | ME-7, FX-RATES, FX-READ; mounts after FX-4 | W5 (build beside FX-4) | + c (D9), h |

About five and a half lane-days for ME-5..ME-8, plus half a day added to FX-4. The calendar is paced by FX-1, ACCT-DOC-PAYABLES, FX-4 and the accountant.

## For the owner

1. The plan for bills between your own companies and one combined set of statements is sound and can go ahead in its turn; each job (home currency, exchange rates, converting a foreign company's books) is now built once.
2. One money mistake was caught on paper: when one company owes another in a foreign currency, the month-end rate adjustment would have left a false leftover on the combined statements every month (50.00 on a 1,000.00 US dollar bill). The fix is in the build instructions.
3. The two mistakes from the last review are fixed: no pair of companies can be cancelled out twice, and a tax you cannot claim back shows as a real cost instead of a permanent mismatch.
4. The combined statements in two currencies come last, after the foreign-currency work, and still need your accountant's answer on how to convert a foreign company's books; please also ask whether an exchange gain between your own companies stays in group profit.

A copy of this note is saved at `/tmp/claude-1000/-tmp-claude-1000-mythos-work/ec9662af-0d01-4ac4-9529-d380e3889991/scratchpad/MULTI-ENTITY-ADDENDUM-1-design-read.md`; nothing was written to the repo.

## Orchestrator ruling (2026-12-11)
GO for ME-5..ME-8 with amendments 21-36. Amendments 23 and 28 (additions to FX packets) and 33 (gate c narrowed) are adopted as written; the FX packets they name carry them. The writer queue in Corrected waves is adopted as the global ledger writer order: ME-3a -> ACCT-DOC-CORE -> REVERSE-1 -> ME-3b -> FX-1 -> ME-5 -> FX-3a -> ACCT-DOC-RECEIVABLES -> ACCT-DOC-PAYABLES -> ME-6a -> ME-6b -> FX-3b -> FX-4; INV-VALUATION (INV-BOOKS-RECEIVE and later), REVREC and BILL-CLAIM writer packets are slotted by the orchestrator at integration. No ME-5..8 lane starts until FX-1 lands.
