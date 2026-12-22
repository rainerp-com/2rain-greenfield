Verdict: REVISE
6de53f8976cc95c24f795f2c40623f230c0dc44e

Read: 817c849c7..6de53f897, by reading only. Nothing was run. The diff holds no migration.

## Blocking defects

### B1 (money, medium to high). The same money can be held twice, or held after it was paid back

- Where: `apps/web/src/surface-contract.ts:765-778` (the packet newly offers Release on a hold's application;
  for a refund that stays closed), `apps/web/src/surface-runtime.ts:6835` (`held: state !== item.states.void`)
  and `:6788` (the sentence). Release is `#unapply` in `open-item-capability-executor.ts:2639`. It writes no
  journal and leaves the hold Open; only a later, separate Void reverses the entry.
- Nothing ties a new use of the receipt to that open hold. The target-issue checks (`:1840-1910`, and
  `open_item_target_hold` in migration 0183) read only the receipt's balance, which Release has restored.
- Scenario 1, held twice. One receipt of CAD 300.
  1. Hold HM-1 for CAD 300. Liability 300.
  2. Release it on the receipt. Receipt balance 300, HM-1 Open, liability still 300.
  3. Do not void. Issue HM-2 for CAD 300 from the same receipt. Every check passes.
  - Books: liability 600 for 300 received, and receivables 300 too high.
  - The record page says "CAD 600.00 still held for this record and owed back".
- Scenario 2, paid back but still held. Steps 1 and 2, then refund CAD 300 in cash from the receipt.
  - Books: cash -300, liability still 300, HM-1 an open receivable of 300.
  - The record page says "CAD 300.00 still held ... and owed back. Release it from the receipt", which is false.
  - Open items count every open receivable debit (`packages/postgres-provider/src/open-item-detail.ts:119-135`,
    `summarizeOpenItems` in `packages/canonical-model/src/open-item-detail.ts`), so where that account page or a
    statement covers this type, the customer is shown owing 300 they do not owe.
- No refusal and no warning at the second use. The row text "Released, not voided yet" is the only sign, and the
  total above it contradicts it. The record lists the two-step gap as a follow-up, but says only that "the books
  still show the liability"; it does not say the money can be used again in the gap. Claim 4 ("the sum still
  held ... equals the liability account") holds because both are wrong together.
- Fix expected: make release and void one confirmed operation for a hold. If that needs a new binding, then until
  it exists refuse any new use (hold, refund, apply) of a receipt while a hold it funded is Open and unfunded,
  under the receipt's lock. Separately, count only the funded part as held on the record page, and show a released,
  unvoided hold as its own line ("released, void it to correct the books"), not in the total. The page change
  alone is not enough: the ledger would still be wrong.
- Test that would catch it: in `staff-held-money.test.ts`, after `b.release(...)` and before `b.voidHold(...)`,
  try a second hold of 300 and a refund of 300 from the same receipt. Expect a refusal, liability 30000 and one
  live hold. The test today always voids straight after the release.
  `customer-credit-hold.test.ts` (`row(open, '300.05')` expects `held: true`) fixes the wrong total in place.

### B2 (figure shown, medium, narrower). A second link on the hold type counts the same hold again

- Where: `apps/web/src/surface-contract.ts:790-799`. Every link of the hold's create except the customer one is
  taken as "held for", as long as it points to the page's record type. The "Held for" link itself is never checked,
  although `checkCustomerCreditRefund` identifies it by ID.
- Scenario: the owner later adds an optional link "Related order" to Held money (`addLink` allows optional links on
  a type the owner built). HM-1 for CAD 300 names Order 1 in both links. `heldMoneyDetails` reads the list once per
  link and adds both: "CAD 600.00 still held for this record". If "Related order" names Order 2, Order 2 also says
  CAD 300 is held for it, though the hold is for Order 1. The books hold 300.
- Fix expected: use only the relation the design declares as "Held for", derived the way the checker does, and
  never count one hold ID twice.
- Test: add that optional link to the unit fixture, bind the order page and expect exactly one `heldMoney` entry;
  one hold naming the order twice shows 300.00.

## Answers to the row's questions

- Held twice: yes, B1. A plain repeat of the same issue, release or void is safe by the code and is tested.
- Wrong customer: the money must be the hold's own customer's (review `:1615`, execution `:1897`). The record it
  is held for may belong to someone else, see N1. Wrong company: the application path is company-locked.
- Counted as income: no path found. The only counter admitted is `other_current_liability`, alone, on an untaxed
  document with no lines. Release and void write no income leg.
- Voided while funded: refused by state, by applied amount and by the live ledger sum. A void is dated today or
  later, so a hold taken in a closed month can still be ended.
- Reserved rulings: none taken on tax, the variance role or currency. See N2 for the choice of role.
- Customize path: preview, save, review and approval are kept; staff review rebuilds the whole change and compares
  it. The AI drafter uses the same builder and the author's own readable lists. No grant or permission is added.

## Non-blocking notes

- N1. A hold for customer A can name customer B's record, with no refusal. B's page then says money is held for the
  record without naming A. Disclosed in the record. Show the customer on each row, and warn when they differ.
- N2. ADR-0093 has a ratified control role for this, `customer_deposits` (lines 98 and 103), which manual journals
  cannot touch. The packet uses `other_current_liability`, which they can. Disclosed; the owner should confirm it.
- N3. With one active `other_current_liability` account the poster picks it by itself (`open_item_post_role_plan`),
  even if it is a designated intercompany due-to account (0185). Deposits would then show as an intercompany
  difference. The issue review shows the account name, so it is visible, but the setup text should say so.
- N4. Someone who may read the record but not the holds sees "could not be shown" on every such record page.
- N5. Closing or cancelling a record with held money is not refused; the page only warns. Disclosed.
- N6. `refundTerms` for a hold does not say the liability stays on the books until the void. Add it with B1.
- N7. AI guidance contains the word "deposit" as an explanation. It names no industry; acceptable.

## Controls that are not genuine, or prove less than they claim

- All seven `original` texts occur exactly once. The 209 control entries in `test/evidence` that point at files this
  packet changed (its own seven included) each still match exactly once at the tip.
- `held-more-than-received` and `held-from-another-customer` remove only the check in the review step (`:1633` and
  `:1615`). The checks that protect the money at confirmation (`:1910`, `:1897`, `#apply` `:2401-2413`, and
  `open_item_target_hold` for the amount) stay in place, so the claims "No more is held" and "is never held" are
  not what goes red. Their tests call only `review`. Reword the claims, or confirm after the balance has moved.
- `record-counts-live-holds-only` is genuine for a voided hold, but its test also requires the B1 total.
- `held-money-is-not-income`, `hold-needs-received-money`, `hold-draws-on-posted-credit` and
  `funded-hold-not-voided` do remove what they name, by reading.

## Join notes

- Trial merges of the tip with each other row (at its branch tip today): `package.json` and
  `test/helpers/reachability-producers.ts` conflict with all but OWNER-DISTRIBUTION-1, which merges cleanly.
  UNIT-STOCK-2 also conflicts in `.github/workflows/ci.yml`. Regenerate these; do not hand-merge.
- These merge without a conflict but are edited by several rows, so read them after the join: `surface-runtime.ts`,
  `component-registry.ts`, `app-server.ts` (the count of allowed form fields), `ai-draft-kinds.ts`, `ai-draft.ts`,
  `targets.ts`, `staff-field-preview.ts`.
- GO-LIVE-WAIT-1 also edits `staff-refund-draft.ts` and `staff-refund-screen.ts`: its "not sent" result must reach
  a hold's save as it does a refund's.
- No migration number or reader rung is taken. The new PostgreSQL file is on shard 27, estimate 260 s.

## Not verified

- Nothing was executed: no test, control, typecheck or browser page. B1 and B2 come from reading the code; the B1
  test above would settle it in one run.
- The packet's reported PostgreSQL and control results, and hosted CI for this SHA.
- Whether an account page or statement can be published over a hold type today (the binder needs every receivable
  type in its source lists). B1's ledger and record-page figures do not depend on it.
- That a "Held for" link refuses another company's record at the database. I relied on the general link rule.
