Verdict: ACCEPT
205f156124b67ab0f93b38be3fc9dbceb427877e

Range read: `cacd284d7..205f15612` (9 commits, no merges). The last one only moves the page's markup into `component-registry.ts`; compared as text, the moved code is the same. By reading only: no test, compiler or database was run.
ACCEPT is about the code. The packet record at this SHA is unfinished: see "Before the join", item 1.

## Blocking defects
None found.

## What was checked, and why it holds
- No migration, grant, permission or stored write. The facts and the ledger are read in one READ ONLY repeatable snapshot.
- Ledger side. `ledger_statement_page` (0187) signs assets D-C and liabilities C-D, so both sides compare with the right sign. It is filtered by control role and compared per currency, also for a currency only one side has. More than 500 rows refuses; it does not cut the list short.
- Dates. Issue posts on the document date and void on the later of today and the original day (0155:404-446, 0182:63). `historyOf` uses the same two rules.
- Later payments. The apply event carries `applications`; the un-apply event carries `unapplied` (executor 2501, 2796). So taking a payment back cannot overwrite its first day.
- Today's proof. Stored applied and balance must equal the live applications, or no figure is shown. A draft cannot be voided and an issued item cannot be archived by a generic operation (`open-item.ts` binder), so neither can slip in or out.
- Company. Items, applications and events are each filtered by company; the read scope is one company; an archived company is refused.
- Currencies. They are never added, in the ageing, the comparison or the statement.
- Authority. Every list must be readable, unfiltered and not narrowed. The policy epoch is checked in the snapshot, and authority is verified again after it.
- `authorizeOpenItemDetail` keeps its checks after the refactor: `own` carries the same query ID as before.
- Generic: it is built from `openItems` declarations, with no industry word in runtime code. There is nothing new to draft, so no AI gap.
- No ruling on tax, the variance role or currency was taken.

## Before the join
1. The record says `Status: BUILT (gates green in lane...)`, but its Gates section is `GATES_PLACEHOLDER`, its Controls section is `CONTROLS_PLACEHOLDER` and its claim block is `RECORD_CLAIM`. At this SHA nothing shows that any gate or control ran. Fill these in with real counts. A later commit that changes code needs its own read.
2. Run on GitHub: `open-accounts`, `from-blank-sale`, `from-blank-purchase`, the X38 open-item detail tests (their authorization was refactored) and the six controls.

## Non-blocking notes
- Permission difference the record does not explain: the X38 list and the issued statement (0124:124) also require a report-field permission for each amount. The new page passes `fields: []` and asks only for the lists (`semantic-query-gateway.ts`, `authorizeOpenItemLedger`). Each item field is one the chosen list already returns, so no new item field is shown. But a role refused the X38 total can now see the same total here. State it as a decision, or require the same permissions.
- `bindOpenItemLedger` does not check that the application list returns its amount. An earlier day's balance can therefore reveal an amount that list leaves out.
- Untrue sentence: "These documents never post to the ledger, so they cause a difference" is shown whenever such a type exists, even with no such document and directly under "this total equals the ledger". Say "they would cause", or show it only when there is a difference.
- Untrue sentence: when the release itself cannot be bound (a type has no whole list), or the time limit passes, the page says it is "not available to you" and blames the person's access.
- Untrue sentence: a counterparty the person may not see gives "do not add up with their own history". That is an access matter, not a wrong record.
- Untrue sentence: a badly formed date gets "Choose a first day that is not after the last day".
- The 10,000 limit counts all documents and applications ever issued, settled ones too. At one invoice, one payment and one match per sale it is reached near 3,300 sales, and the whole page then stops for good. The refusal says to open one customer, but it shows no customer to click. It is loud, but it needs a follow-up in the record.
- A single statement says nothing about the ledger. The brief asks that each total equal the control account or say by how much not. One party has no control account, so this is reasonable, but the record should say it.
- The due day itself is "not yet due" here and in the 0-30 band on the X38 list, so an invoice due today sits in different groups on the two pages.
- For receivables the "Invoices" column holds every debit-side item, including refunds.
- The menu links show to people the page will refuse (the record says so).

## Controls
- All six `original` texts occur exactly once, and each replacement removes the protection it names. By reading, each named kill should fail with its stated message.
- A script compared the 391 control entries in `test/evidence/*.json` that point at files this packet changed: no older control lost or duplicated its text.
- No control or test covers the "history must prove today" refusal (claim 3). Suggested: change one stored `applied` amount and expect `unproven`.
- No control or test covers the event's own-company filter added in `cd5e869c3`. Suggested: remove `legalEntityId` from `readDays` and show a wrong day, or say it is only a second guard.
- The two from-blank checks prove a fully settled account only (0.00 against 0.00). The non-zero agreement is proved in `open-accounts.test.ts`, whose books are set up by SQL.

## Join notes
- Shard 189 is taken: `packet/OWNER-DEPOSIT-1` uses it, and `packet/BATCH-252` already runs to 195. Renumber, then run `regen-shared`.
- `surface-runtime.ts` and `app-server.ts` are also changed by BATCH-252, MENU-VISIBILITY-1, OWNER-PRINT-1, BOOKING-TIMES-1, PRICE-FORMS-2, STAFF-PICKERS-1, STAFF-PUBLISH-SET-1, OWNER-DEPOSIT-1, FILL-FROM-FILE-2 and RUNNING-CHARGE-2.
- `serving-gateways.ts` is also changed by BATCH-252, OWNER-PRINT-1, BOOKING-TIMES-1, PRICE-FORMS-2 and RUNNING-CHARGE-2. Several of these also change the composition roots.
- `component-registry.ts` is also changed by all of those except STAFF-PICKERS-1.
- `ledger-styles.ts` is also changed by FILL-FROM-FILE-2 and NARROW-SCREENS-1.
- MENU-VISIBILITY-1 should take over the two account-menu links.

## Not verified
- That anything compiles or passes: typecheck, lint, unit, PostgreSQL and the red runs of the controls.
- The printed sheet and the clicked journey in a browser. The record says no browser walked it.
- Speed near 10,000 facts within the 2-second statement limit.
- Behaviour after a company changes its time zone or day start (the record lists it).
