# Current plan — active execution state

> **RULE ZERO: general blocks only (`AGENTS.md`).** Owner, 27 December 2026. In
> build now: SMART-LIST-1, TICK-ACT-1, BOOKS-REPORT-1, IMPORT-BOOKS-1 and
> BUTTON-ACTS-1. They replace the 18 optional hand-made pages; the rest of the list in
> `test/architecture/general-blocks.baseline.json` follows.

## Active delivery plan for purchase and sale

**16 December 2026 · Owner direction.** This order supersedes the sequencing below.
[Dashboard](owner-dashboard.md) · [Engineering evidence and alternatives](program-reviews/2026-12-16-reuse-and-delivery.md)

Finish two owner-built workflows from an empty company. Keep the shared engines.
AI may write reviewed platform code for a missing operation. At runtime, AI and
Customize must propose the same editable change through the same permissions,
preview, review and release process. A different person approves publication.
No tenant scripts with posting or approval authority. Keep industry names in
examples. Freeze the six existing AI authoring exceptions.

**December 23 · Owner direction: the core first, then everyday work.** A new company starts blank and, using only Customize, the assistant and small company rules, runs a full month of rental, repair or fabrication and closes its books. Everything is a shared part or that company's own customization; each new shared part must fit at least two trades.

- **Finish first:** batches 261 to 263, STEPS-2, BILLED-CHARGE-1, COMPANY-RULES-1. The LOST-UNIT-1 trial stays as it is.
- **Side by side, wherever files do not overlap:** A, the real sign-in: Customize, the assistant and scheduled work for a real owner; it ships closed, and each kind of change opens only when it is built, tested and reviewed. B, missing parts of rental, billing and jobs: pausing rent, percentage fees with early 28-day billing, a delivery that hands over a stocked unit, closing only when every linked task is done, and the others released from the hold. C, a check of 163 core rules, each marked works, needs setup, needs a small rule or needs a missing part, and "works" only when it ran on a database. D, sending and repeating invoices, with a person's approval and a fake sender. E, making products into stock at full cost. F, everyday selling, buying, stock, books and control.
- **Last, only when the owner asks:** payroll, tax services, card processing, live bank feeds, web stores, several currencies, combined company books, advanced warehouse, drawings and cutting plans, phone calls, cameras.
- **Done means** all 163 core rules pass or are listed with the reason, 40 everyday tasks pass from a blank company in the real sign-in with exact amounts and undo, and changing company A leaves company B's screens, stock and invoices the same.
- **The owner is asked first** about any new or wider permission, credentials, paid or outside services, new ledger accounts, tax, and anything that posts or sends without a person's yes.

**December 23 · Owner direction: customizations, not settings.** No shared setting for one customer's wish: each customer's differences are its own customizations, and a part a customer has not added does not exist in its app. Each customer may also have its own small AI-written rules, run only through the safe shared actions; this relaxes the 26 November "last resort" rule for this use only. No tenant scripts with posting or approval authority: a rule proposes, a person reads the figures and says yes.

- **Now:** the design note of COMPANY-RULES-1 ([charter](packets/COMPANY-RULES-1-charter.md)), then one independent design read. Built only after batch 263 is joined, as Critical work with full reviews. The LOST-UNIT-1 trial is unchanged, and neither lane may use company rules.
- **After the trial reports,** whichever lane wins: rebuilding the built-in orders from blocks resumes, because built-in screens show customers things they never asked for.
- **The test that matters:** change customer A; customer B's screens, stock and invoices stay exactly the same.
- **The owner is asked first** about new or wider permissions, rules that act with nobody watching, posting without a person's yes, network access, and tax.

**December 25 · Owner decision: the trial is over, and the version built from blocks (lane B) wins.** The hold below has ended.
LOST-UNIT-2 brings the winning version onto today's code. The preparation for rebuilding the built-in orders from blocks, PRICES-HOME-1 and COST-HOME-1, has started.

**December 23 · Owner direction: a trial before more behaviour choices.** A strategy study found the foundation right, but owners can configure too much of how an action behaves, so every possible design has to work: BOOKING-EDGES-1 had 18 blocking defects over 8 rejected rounds, about 10 of them only for that reason. The direction to test: features write to two shared books (what moved; who has or is promised what), and behaviour is a small set of standard actions, reviewed platform code with few choices. This fits the 16 December direction. Still no tenant scripts with posting or approval authority, and no industry-specific code.

- **Continue:** batches 260 to 263 with everything accepted for them; STEPS-2, its review round and its join, not widened; bug fixes, screens, lists, search, speed, and line work such as LINE-PRICE-1.
- **On hold until the trial reports (ended on 25 December, see above):** new change kinds, and new options on existing ones, that configure what an action does (TAKE-AND-BILL-1, CREDIT-LIMIT-1; by the same rule STEPS-EMPTY-1 and LINE-APPROVE-1); rebuilding the built-in orders from blocks and its preparation (PRICES-HOME-1, COST-HOME-1; by the same rule STARTER-2, TESTS-MOVE-1, BUILT-IN-OUT-1). A held item that wrong money or stock needs is done, and the owner is told.
- **Trial (decided on 25 December: lane B), LOST-UNIT-1 built twice** from one base (after 263 is joined), with the same model, business rules and review standard; neither lane sees the other's branch. Lane A: one reviewed "Report lost" operation in the platform; the owner chooses only the record type, the fields for unit, customer and replacement price, and who may press it. Lane B: the same result with configurable blocks and steps, widened where needed.
- **Judged by** about 20 worked examples written by a third agent before either lane starts and kept out of this public repository until both are code final; then the same examples run on both. Reported for each lane: money and stock defects, other defects, review rounds, lines added, changes to shared code. A lane stops after 3 review rounds and is reported as it stands.
- **Lane A wins only if** it has fewer money and stock defects and needs no more review rounds than lane B; otherwise the current plan continues and the hold ends. It is one sample: the owner reads the result and decides on the wider plan. Only the winning version is merged, through the normal review and CI.

**December 21 · Purchase and sale by clicking: 2 of 2.** An automated test, acting as the owner in a real browser, built and ran a whole purchase and a whole sale from a blank company by clicking, in one green [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50924081973) of batch 250. Three hosting steps come first (install, invitation, storage drafting switched on), and the home page and invitation link are opened by address; [BATCH-250B](packets/BATCH-250B.md) states both claims word for word. Next: labour cost, several billing rules per record, an approver the owner names, rented units as stock and the storage clean-up (batch 251), then rental and repair journeys by clicking.

**December 18 · Batch 244: compile speed, billing rules, job profitability, two companies, go-live, fixed assets.** One pull request lands batches 243 and 244 on one full run on the same head ([full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397)). Compile passes are metered and every step proved equal; the 30 s target is still missed. Line pricing rules are back with exact posting (Critical read owed: it touches release verification). Invoice and bill lines name their job and statements show the prior period; migrations 0186 to 0188. The two-company step has its safety checks (migration 0189) but its Customize setup is a stop, and under ruling 5 the default demo person cannot open Admin's guide or tour until it is granted. Owner activation: the deployment starts the worker (migration 0190; its direct grants went into the allowlist at integration and are owed a Critical read). Built-in orders link to owner records. Fixed assets and depreciation are groundwork only (migration 0191; product wiring stopped). The billing Customize PostgreSQL test uses the larger install volume preset.

**December 18 · Faster compiles, calculations, one combined business, scaffolded change kinds, units for stock.** Long change chains now compile each change once, with identical output (accepted; the 2 to 4 times speed-up wanted on a slow host needs a follow-up). An owner can write a small calculation as a reviewed, example-checked block that cannot touch the clock, randomness or outside data. A rental, repair and distribution business now runs end to end under test, published through Customize; the gap list is the deliverable. New Customize change kinds are declared once and scaffolded, with five existing kinds moved over byte for byte. Owner-built receipts and shipments take any unit, and line stock can charge its record at cost. Integrator moves: PostgreSQL shards 115 to 121, reader rung 127 to 129; the language-coverage decision for the units packet is unobserved and needs a later review. UNIVERSAL-CALCULATIONS-1 was left out of this batch because the language-coverage walk does not terminate on its recursive terms (lane COVERAGE-RECURSION-1 is addressing it). Combined checks: [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397).

**December 18 · Orders from a record, profitability, two companies, owner go-live.** An owner-built record can now create a draft purchase or sales order, optionally for only its short lines (accepted; low notes: a negative on-hand inflates the quantity, and it is a button, not a step). A record's page shows revenue, cost by account group, margin and postings, read-only (accepted; margin covers manual journals only, follow-up JOB-PROFITABILITY-2). One step can book both companies and a consolidated read shows mismatches; engine only, granted to no role (accepted; follow-up INTERCOMPANY-2). An approved design can go live without a publishing-service call (accepted; follow-up OWNER-ACTIVATION-2: no deployed process starts the worker loop). Owner-built purchase and sale cycles are still 0 of 2: the journeys now list 14 operator or service steps an owner cannot yet do alone. Migrations 0184 and 0185; PostgreSQL shards 112 to 115. Combined checks: [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820).

**December 18 · Supplier confirmation, line pricing, linked moves, AI parity.** An AI-saved supplier design is now confirmed in Customize and reviewed (independent review accepted, low notes). Owner-built priced lines take no-charge, percent-off and amount-off rules, rounded once half to even and posted exactly (accepted; one follow-up: a gross containing a division is rounded twice, by at most one cent, stored equals posted). A confirmed move on one record can also move the record it links to in the same step (accepted; follow-up: the atomic-move control does not truly remove atomicity). A hand-typed matrix compares the visual builder with the AI drafter (follow-up: make it exhaustive). Reader rungs: linked move 127, line pricing 128; PostgreSQL shards 111 and 112 added. Combined checks: [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50240439658).

**December 18 · Reopen supplier terms; settle on signed-in pages.** The signed-in Builder now reopens the author's saved supplier terms as editable fields, checks the saved design replays exactly, and saves again against the original proposal (hosted [focused run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50214907223/job/154868257568), 26 UI tests, two mutation controls). A customer receipt correction now runs on the signed-in payment page ([run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215571062)), and the remaining apply, release, issue and void steps in the supplier, receipt, return and refund journeys use the signed-in forms; refund-paired releases stay service calls. Combined checks: [full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177). Still open: first grant, stock account designation and go-live after approval.

**December 17 · Supplier release and editable terms.** The [supplier journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298461) confirmed a release through the signed-in payment page and checked the stored application, balances, approval and ledger on replay. Use the same operation on a customer receipt next. The [saved design reader](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50212188460/job/154859266739) checks both posting versions and every member. A separate check still needs to show editable values, reuse the same proposal and confirm it for independent review.

**December 17 · Supplier choice through the manual builder.** At `ec3b3124b`, [scripted drafting](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172120) produced the same recorded change as Customize for two supplier mappings. Removing the readable filter or the second check for names that look alike broke the corresponding test. All 76 focused tests passed. No provider supplies the new choices yet. Reopen only an author’s exact saved terms, recheck the live permissions and require confirmation before submission for independent review.

**December 17 · Separate storage preparation and activation.** At `b00f7af27`, the [receipt-backed payable test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50173169652/job/154726457668) checked that an early verifier call kept the attempt usable and the worker refused a different attempt. The storage receipt matched the tenant, environment, generation and both releases. The signed-in reader observed the switch only after verification. The test uses separate database roles with shared fixture credentials. The later payment design still uses the publishing service. Keep that service’s checks for the upgrade base, agent operations, structure cycles, report indexes and active roles. Production also needs recovery and inventory reconciliation.

**December 17 · Preserve an approval while preparing storage.** The [original test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166825586/job/154704274007) at `d146ae966` produced a terminal refusal before the publishing service prepared storage. At `2e7cac31c` the [same supplier test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50167613735/job/154707046138) observed two responses of `STORAGE_NOT_READY` with no stored outcome and no release change. The existing service then swapped that same attempt. A later verifier call reported `SWAPPED_VERIFIED`. The check uses existing evidence and the normal activation checks. It adds no grants. Preparing storage still needs a separate service.

**December 17 · Applying payments and assigning permissions on main.** [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) merged at `32f0ef154` after [full queue verification](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039). The signed-in payment form can show matching open balances, apply an amount to a bill or invoice and display where it went. The sale correction still uses a service to release the payment before voiding. An owner assigned and revoked a published role. The first permission grant and account assignments for stock remain operator steps.

**December 17 · Payment entry and approvals on main.** [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) merged at `7c66da8b5` after [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162). The owner can enter and confirm receipts and supplier payments. Sale and return designs have an independent reviewer. Initial grants, stock accounts and activation still need operator or service setup.

**December 17 · Partial settlement with two suppliers.** At `d518ddb72` the [supplier test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50159420305/job/154678130619) verified the party filter, refused an excessive amount and checked the remaining balance and approval after retry. The test issues the bills through a service. The signed-in payment form is read with scripts disabled. No new engine code.

**December 17 · Publication and reversal checks on main.** [PR #339](https://github.com/rainerp-com/2rain-greenfield/pull/339) merged at `9e57e223d` after [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50132127940). The tests exercise independent browser approvals and one void form for supplier payments and two types of customer refunds. Operator setup and service settlement are still required.

**December 17 · Reuse of the void form.** At `06593c2b4` the purchase and both refund journeys submitted the same form controls over authenticated HTTP. No engine change. The [receipt](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50115066688/job/154522102378) and [deposit](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50115066688/job/154522102344) checks verified the restored credit, no active application and unchanged journal on retry. Queue waits were 2 and 2 seconds. The jobs took 464 and 428 seconds including setup.

**December 17 · Voiding a replacement payment.** At `2744fa023`, the [signed-in purchase check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113114855/job/154515245471) used the published payment detail for issue and void. Chromium parsed the forms with scripts disabled. The original server rejected an altered revision, then accepted and replayed the unchanged void. The receipt invocation, payment header and journal survived the retry. The job waited 2 seconds and ran for 514 seconds. Application and unapplication remain service calls.

**December 17 · Independent browser review on the development branch.** At `7ce5ac180` the [purchase and two refund tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50109287176) observed eleven approvals across three isolated companies. Each journey used one invited reviewer and checked the actual approval, receipt and activation attempt for each preparation. The reviewer saw no pending choice before the test granted membership and eligibility. The service still activates the release. Retain operator setup as an explicit dependency.

[Earlier tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50105812922) requested two browser confirmations per design and all three stalled at the third design. The revised tests confirm once in the browser and exercise the competing proof and replay at the service. No rate or authority change. The three jobs waited two seconds each and ran for 669, 448 and 541 seconds versus 474, 343 and 434 seconds with [service approval](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50101847600). These totals include environment setup and verification. They do not isolate reviewer time.

**December 17 · Owner sign-in on the development branch.** At `f55db3bac`, the [three focused checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50101847600) enrolled the owner through Chromium, then used that application session for the purchase and both refund journeys. The earlier fixture-only login failed the enrolled-author check. In two isolated local checks the initial install took 145 and 139 seconds. Enrollment, virtual passkey sign-in and opening the Builder took 3.2 seconds together. The hosted jobs waited two seconds each and ran for 474, 343 and 434 seconds. The tests still supply author and reviewer access. Verify independent reviewer sign-in separately.

**December 17 · Stock approvals.** At `51c233ce7` the [starter sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553302964) and [return with refund](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553303082) used browser approval for all four and five designs. The [installed-stock checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553303007) also passed. The [first return run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50119534269/job/154537849744) timed out at the final confirmation. The revised return test uses the signed-in identity service to check the negative case before provisioning. All five decisions still use the browser, bringing the expected request count from 31 to 30 without changing the identity limit. The earlier timeout has no confirmed server diagnosis.

**December 17 · Payment entry with a different party link.** At `5beacf073` the [purchase](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032706), [stock sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032506), [returned sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032654) and [installed stock](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50127265522/job/154565032668) runs used the same form reader. Selecting the supplier or customer required a different relation and record ID with zero engine or AI changes. Opening the form through saving took 750 and 633 ms for supplier payments and 1016, 778 and 1520 ms for customer receipts, including launching Chromium. The four jobs waited 2, 2, 2, 2 seconds for runners. These are execution measurements, not a comparison of engineering hours.

**December 17 · Missing and inactive posting accounts.** At `84bcc1866` the [purchase check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50130427294/job/154576108949) verified that the missing cash assignment showed setup guidance and withheld confirmation. After setup the same draft posted against the new account. [Five unit checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50130427294/job/154576108957) include inactive accounts and distinguish an unqualified missing account from a qualified mapping or permission error. No change to posting or grants.

**December 17 · Posting the receipt through the form.** At `2520518c6` the [stock sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544207) and [return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544114) used the same form checks as the [supplier payment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544262). Review left the draft, invoice and journal unchanged. Confirmation recorded the receipt once and left the invoice open. The [installed stock test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50131117218/job/154578544281) retained the service replay check. Chromium parsed controls with scripts disabled. The signed-in session sent the forms over HTTPS.

**December 17 · Sale correction.** At `83bbcdde8`, the [owner-designed stock sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597011775) used the existing void form twice after service release. Each altered revision failed. Both headers, the mirrored entries, unrelated postings and the archived allocation were checked after preview and refusal, after confirmation and after retry. Chromium read the controls with scripts off and the signed-in session sent the requests. The [installed case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597012030) retained its service replay check. The [return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597011802) kept its refund path. No new engine code. That version still used service calls to apply and remove payments.

**December 17 · Matching open balances.** At `b04775eaa`, the [sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765963), [return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765967) and [purchase](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765914) followed a signed-in link and read the document reference and outstanding amount. The link and panel were absent after service settlement. The [unit checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146552583/job/154632765943) cover incomplete lists, the party filter and indistinguishable references. The journeys use a single eligible document and matching amounts. The later supplier test covers a smaller payment and a second party.

**December 17 · Payment application.** At `aeefc2fa4` the [customer receipt](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431193), [supplier payment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431164) and [returned sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431234) used one signed-in application form. A separate [interrupted confirmation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50153544407/job/154657431236) check observed a committed partial application before losing readback and replayed the same signed line. The stock planning file hit its 18-minute evidence limit twice. Both tests passed in a [single-file retry](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157885094/job/154672718363) with the same 30-minute job limit as shard 88. The job took 1276 seconds. The other four PostgreSQL jobs passed on the original run.

**December 17 · Applied amounts.** At `0dc5999f2` the [purchase](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930636), [sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930478) and [return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930429) each verified one document after settlement. [Unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157373704/job/154670930484) also checked multiple applications and incomplete or unreadable data. The reads do not share a database snapshot. Removing an application still needs a service call.

**December 17 · Selecting permissions.** At `05ca85295` the [eight role tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157952718/job/154672972062) exercised the guide’s grant calculation for explicit selections on a published definition. At `36bec0f3c` the [assignment and revocation tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50161561298/job/154685763779) passed in 358 seconds including setup. A test release installed a role with two selected permissions. The owner assigned and revoked it by passkey. The employee used signed-in service calls to create and read a stock draft. An unselected update was refused. The next step is a shared editable role proposal in Customize. Keep the initial grant and stock account designation separate. Activation must prepare any approved storage changes before asking the verifier to switch releases.

**December 17 · Choosing the starter chart.** At `fcc4147bd` the signed-in [company setup test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118181187/job/154533070006) used the field labelled “Starter version (2 includes inventory and customer credits)”. It verified both accounts among 31 additions, preservation of account 1340 and one consumed setup approval. The previous label suggested 1. This changes guidance only. The operator must still designate accounts for stock posting.

**December 17 · Stock cycle account checks on main.** [PR #337](https://github.com/rainerp-com/2rain-greenfield/pull/337) merged at `7223c2076` after [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50094017284). At `b085063fd`, the [signed-in stock cycle](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50004005109/job/154136989244) used the existing Canada version 2 starter and verified six code and role pairs, one approval and an unchanged replay. The additional inventory account and privileged assignment remained. The four settled invoice and receipt lines matched the account IDs from setup, including both sides of receivables. Setup took 3.21 seconds inside the 530 second test. No isolated timing is available for the earlier individual entry path. This check uses a provisioned role and the existing engines.

**December 17 · Starter chart and order reference messages on main.** [PR #336](https://github.com/rainerp-com/2rain-greenfield/pull/336) merged at `7a3ec893a` after [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50009193553). At `381070108`, [company setup](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49992072051/job/154097975460) used the existing signed-in browser and a company bookkeeping grant supplied by the fixture. After the owner started the books and added account 1340, Canada version 2 for CA added 31 active accounts in one approval. Seven role codes matched, including inventory, accrued liabilities and cost of sales. The fixture revoked the grant. The label still suggests 1. Keep the starter version explicit. This creates accounts only. Assignment to stock and first access remain open.

**December 17 · Order reference searches.** [Before](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49987537624/job/154083168967), the employee saw a save failure during search. At `d45653a99`, [the same assigned employee scenario](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49991141929/job/154094916767) checked a location and a party on each of two published order forms. All eight searches, including opening and typing, showed the access refusal and offered no records. The editor distinguishes a typed permission failure from other errors. Direct list refusals remain separate checks. No new rights or company scope changes.

**December 17 · Signed-in posting forms and account guidance on main.** [PR #338](https://github.com/rainerp-com/2rain-greenfield/pull/338) merged at `9fbc8fb72` after [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113609504). It covers the supplier bill and payment review forms, replacement payment confirmation and retry, both customer refund setups and the refusal when account selection is ambiguous. Initial permissions and stock account assignment remain operator steps.

**December 17 · Confirming the replacement payment.** The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50085269589) at `098a2e991` exercised the confirmation after reversing the first payment. It checked one consumed approval, matching cash and payable postings, refusal on the other server, retry on the signing server and reconciliation after reversal. The session sent the forms that Chromium parsed with scripts off. The original service checks remain. The first grant and assigning accounts remain open.

**December 17 · Ambiguous posting accounts.** The [original test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50092141315) received a permission error when two cash accounts matched. At `b52bcd766`, the [receipt and deposit cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50094269582) both received account guidance. The tests verified the unchanged drafts, balances, applications and ledger. Preserve the permission boundary when exposing account assignment.

**December 17 · Refund setup through company forms.** At `dca165301`, [two tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50088379471) replaced five direct ledger inserts per case with the existing start date and three account forms. Setup including retries, readbacks and revoking the fixture role took 4.105 seconds for a receipt and 3.902 seconds for a deposit. The jobs waited 2 and 3 seconds respectively. No posting engine changed. The starter chart includes two cash accounts. Confirm an explicit mapping before using it for these payouts.

**December 17 · Bill and payment review.** At `4622079e5`, [one helper](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50012582039/job/154165772641) exercised both signed-in issue forms. Chromium parsed the controls with scripts off. The session submitted each review request and checked the summary, journal rows, confirmation controls and unchanged header and journal. The test still uses the service for confirmation, retry and settlement. Verify a real form confirmation separately and retain the exact replay checks.

**December 17 · Supplier payment entry.** [Signed-in HTTP entry](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49981295109/job/154062866982) passed at `9d78d5a7c`. Chromium serialized the server form with page scripts disabled. The test checked all submitted values, the saved supplier and currency, the draft state and the unchanged journal. Issue, replay, settlement, removal, reversal and reconciliation still ran through the service. Keep the fixture permissions and the outstanding interactive steps explicit.

**December 17 · Grouped fields on main.** [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) merged at `95b9a5faa` after the [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165). At `c11b9fbd1`, Customize sends one field through the original path or groups up to six fields for the same record type in one existing change set. The service still validates the draft and requires review and activation. Two new tests failed on the old form and all 16 focused checks passed after the change. [Preflight passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49977778411). The [browser run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49977773440/job/154051387120) showed both fields in review and read both saved values after reload. The measured pair went from 136.760 to 90.056 seconds across two runs. The single-field control went from 71.036 to 90.311 seconds. The slower runner finished the whole file in 583 seconds versus 538 before. Treat the saved review cycle as verified. The speed difference is a sample. Keep the first grant and stock account assignment open.

**December 17 · Field variation benchmark.** [Two browser journeys](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49974755003/job/154041464350) passed at `027b2d528`. The same form added text and then a whole number on a party, with no new runtime code or AI exceptions. The first definition took 0.873 seconds to enter, then 4.072 seconds to draft, 62.068 seconds to approve and 1.919 seconds to activate. The second took 0.789, 3.968, 61.036 and 2.035 seconds respectively. The runner started two seconds after file validation finished. The browser timings include navigation, exclude fixture setup and do not measure human review. Inspect repeated release processing during approval before adding more workers. Keep independent approval and full verification. This field comparison alone does not establish a commercial workflow speedup.

**December 17 · Assigned orders and refund selection.** [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) merged at `ef26d9d5f` with [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434). The employee can open both kinds of orders. The refund form distinguishes credits by number. Stock account review validates a choice but cannot assign it.

**Owner setup and drafting on main.** [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) merged at `8e92ac211` after [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257). A [browser test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49970010155/job/154025765371) at `98c9905f0` verified the start date and first account from empty books, with a test grant. [Purchase and sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49969520033) at `0317812eb` used one helper to check a second inventory account across receipt, shipment and return. No new posting operation was needed. The first grant and the assignment still require an operator. Keep the owner form and the authorized write as the next setup work.

**December 16 follow-up.** The first [employee order test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49923517466/job/153868299750) at `6c5174cb7` verified the stored customer and draft to open transition. [Both directions](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49929924386/job/153890618317) at `e71f12f9a` used a single verified company assignment to open ten units of supply and six of demand for the same product. The test checked the stored parties, line quantities, absence of inventory movements and creation refusal before assignment and after revocation. No employee grant was inserted for either order. The operator still supplied the first grantor and the owner supplied both parties and the product.

**Drafting from the demo.** [Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49968309653) passed on `04da6a8ae`. The workflow editor now offers only operations whose complete inputs it can describe. Specific grants still reject unsupported inputs. The drafting prompt omits unrelated choices while validation uses the complete release. In the local demo, a scripted record and layout request fell from 377,561 to 232,718 estimated input tokens. A real request saved four changes in one unapproved draft. The meter showed USD 0.84 for the successful conversation alone. The check used the older demo release plus the scoped fixes. The [combined branch](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) and [queue](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257) passed.

**Stock account selection in #333.** At `b72e855f2`, nine unit tests passed locally. The read-only review checks explicit choices against the authorized preview. It preserves existing assignments and refuses conflicting choices regardless of their order. The earlier [purchase and sale checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49956649531) exercised the first version at `de0753784`. The correction passed [queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434). Keep initial eligibility, the owner form and the authorized write separate from this result.

**December 17 · Company access and shared lists.** At `8ede216cf`, the [assigned employee](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982189921/job/154065731592) had a read grant for each of the three resources in the test company alone. The direct location, party and item list requests were denied in the same release and session that returned order totals. The declarations have no company parameter. This confirms the boundary without identifying which policy check denied each request. The browser result above confirms four header controls. Keep company grants restricted.

**Stock forecast access remains open.** The [employee service check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49955199841/job/153976917518) at `6cebc1a9a` returned both published order totals, including the supplied and custom order sources. The test used nonzero custom quantities only. The full figures request refused `location_list`. The [employee stock page](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49928165032/job/153884471117) showed no rows. Keep location-dependent quantities unavailable until the role may read them. Do not infer usable stock from orders.

The [receipt](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49921242200/job/153860302241) and [deposit](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49921242200/job/153860302365) cases at `e9ce2bddf` now exercise the signed-in HTTP choice, review and confirmation for two credits with the same name. Both selected the second issued number and applied CAD 12 of CAD 25 exactly once. A different server refused the confirmation. Repeating it on the issuing server left the stored balances and journal unchanged. Test setup still supplies the initial permissions and books. These checks add no engine or authoring changes.

**December 17 update.** [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) merged at `7444d0c41` after [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030). New credit-backed payouts post and apply against the selected receipt or deposit in one transaction. Older releases keep their original behavior.

**December 16 update.** [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) merged at `f4fc85482` with [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
An owner with a bookkeeping role can start the books and create accounts
through company forms. An operator still grants the first role and assigns
accounts to stock operations. Neither cycle runs from blank yet.
[PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) added supplier reversal, payment correction
and refunds from the original receipt. That earlier payout path could
exceed the available credit. The December 30 checkpoint tests both workflows
from a blank company and measures repeat effort separately from the first use.

[PR #329](https://github.com/rainerp-com/2rain-greenfield/pull/329) merged at `3222d12b1` with [queue verification](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377).
A customer payout can draw on a deposit or receipt. An author can confirm the
same guided proposal in Customize and send it for independent review.
In #329 [the form opens with the saved choices](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49811113497/job/153468314046).
A [provisioned owner](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49818974277/job/153496002360) granted and revoked a newly
published action. The first grantor still needs operator setup.
[Approved stock bill issue](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815354442/job/153483218007) cleared CAD 20 once.
The [follow-up settlement test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49839435246/job/153569235183) reversed that bill,
reissued the receipt cost, paid the replacement, removed the application and
reversed payment. The open payable was CAD 20 and net cash movement was zero.
In #330 [the signed-in form and rollback test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49846131157/job/153592676276)
passed. Changing the order while the issuer waited on its lock refused the post.
Interrupting the issuer after two allocations left the draft and books unchanged.
Fresh approval posted once. The void form accepted the unchanged revision and
a retry kept the original receipt. Confirmations depend on returning to the same
pilot instance. Keep the cross-instance refusal explicit until deployment supports
the same flow across servers. Verify both cycles without fixture access.

**Credit checks for #332.** [36 database tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890413755/job/153749732542)
passed at `0c18c2e1c`. Posting, application and approval consumption shared one
transaction. Competing issues spent the credit once. A forced failure rolled
back numbering, the journal and draft changes. [Signed-in receipt](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49898421061/job/153778361924)
and [deposit](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49898421061/job/153778361786) tests at `449df6613` refused
CAD 50.01 against CAD 50, paid CAD 30 and refused CAD 20.01 against the
remainder. The tests exercised correction, replay and reversal. The [signed-in stock return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49900287308/job/153785190643)
passed at `a9a1efac1`. The signed-in selection and assignment checks above remain separate from a complete browser walkthrough.

**Sale in #330.** The [return and refund](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49851968075/job/153613586221) used the same
customer receipt after the stock returned. Both open balances closed, the
receipt stayed posted and the invoice reversed. No new engine code was needed.
In [an isolated test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49866919666/job/153666641276) before #332 with only the test amount and assertion changed,
a CAD 50.01 payout posted against a customer with CAD 50 available.
The receipt was still open in full. The test checked the stored posting
and retry before reporting the failure. There was no external payment.
The new configuration requires the posted credit and its application together. Keep the cross-server confirmation limit explicit.

[The staff books test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49853549526/job/153619285429) found a separate setup constraint.
The owner held the published actions but lacked the ledger configuration grant.
Starting the books and creating the three accounts all refused. On the follow-up branch,
[a provisioned bookkeeper](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49858473315/job/153638309346) started the books and created
three accounts through published operations. The other company and revoked
membership both refused. The posted [sale and return](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49859737671) and
[purchase and supplier payment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49861445913) then used accounts created with those commands.
[Both bills and payment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49863568309) used the new payable account. The payment also used
the new cash account. The [signed-in company forms](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870284504/job/153678546246)
changed an existing start date and created an account. Both tasks refused
without the scoped grant. Repeating each confirmed form preserved the stored
result and approval count. The [purchase](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49872274353/job/153685562466) and
[sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49872274353/job/153685562315) tests now start with no books date or accounts. The company forms
created the initial accounts. [Supplier settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49873874455/job/153691274033) also used the forms
for the later payable and cash accounts. Keep the
fixture role, first grantor and stock designation visible as operator steps.
[Both stock previews](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49907098542) now match the owner-created accounts
before and after fixture assignment on a branch. These internal checks neither
grant permission nor expose an owner action.

1. **Unblock purchase first.** Issue a matched bill through the existing open-item
   operation. Recheck the approved draft and remaining receipt amounts under lock.
   Commit the allocation, payable and balanced journal together or roll back all
   three. Prove CAD 8 plus CAD 12 clears CAD 20 once, including retry, stale
   approval, overbilling and failure after allocation. Reverse exactly once,
   excluding claimed issue and reversal pairs from duplicate netting. Apply and
   reverse supplier payment through existing settlement. Defer further private
   helper work unless the approved route requires it.
2. **Prove reuse on sale in parallel.** Publish two refund designs against the
   same credit type through one review path. Compare normalized changes from AI
   and Customize for the same intent, with identical available choices. Vary the
   source or field mapping next. A rename alone proves only coexistence.
   Then exercise payment, refund, rejection, retry and reversal against real
   balances. Reuse the same form and AI contract for the next document.
3. **Remove setup shortcuts.** Exercise account selection, permissions and
   independent approval while signed in. Verify starting the books and creating
   the three accounts separately from assigning them to stock operations.
   The latter still relies on database owner access. Reusing the existing books
   permission for a new action would expand what that permission allows.
   Keep that decision explicit. Repeat purchase and sale from blank.
   Reconcile stock, open items and journals through returns and corrections.
   Defer expanding reservation infrastructure until these basic cycles work.
   Keep owner-defined reservations an explicit separate requirement for full
   distribution coverage. Never substitute a supplied order line.
4. **Expand only after measuring reuse.** For each variant record core changes,
   authoring time, review time, queue wait and test time separately. Aim for zero
   new engine branches or AI exceptions and measure the one-third effort target
   in plan §15.7 against comparable hand-built work. Fix the shared contract
   if the second design needs product code. Then repeat across businesses.

Run focused checks before full CI, including learn-tour for component registry
changes. Serialize shared files and heavy checks. Validate the latest combined
change and retain all required integrated gates. Count a workflow only after a
signed-in run without fixture setup. Report publication, posting and settlement
separately. The two-week experiment suggested in planning is a measurement
window, not a delivery estimate.

## Seven reusable capabilities — owner priority, 2026-12-12

Judge coverage by what an owner or the AI can assemble through Customize. Count a
shipped engine, a compiled example and an owner-built workflow separately. Keep
the current architecture. No new industry-specific screens. Messaging is parked.

**Full stock returns and owner-selected money fields.** Merged in [PR #294](https://github.com/rainerp-com/2rain-greenfield/pull/294) at `b41f38b5a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49178881319).

**Owner-designed progress, demand, stock and billing.** Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).

**Outstanding quantity after issue and return.** Merged in [PR #296](https://github.com/rainerp-com/2rain-greenfield/pull/296) at `27f8f4757`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49195903799).

**Stock issue and settlement on one outgoing record.** The [signed-in choice](packets/BUILDER-DEMAND-ISSUE-1.md)
combines open demand and a separately confirmed stock button. [An installed configuration](packets/BUILDER-FULFILLMENT-1.md)
issued six units and settled CAD 33.06. The [first signed-in list test](packets/BUILDER-ISSUE-LIST-1.md)
exposed a double count. Issuing 17 of 20 left 3 on hand and 17 committed until manual closure.
The [new remainder calculation](packets/BUILDER-STOCK-REMAINDER-1.md) kept the projection at 3
through preparation, issue and full return. Closing after the return cleared the restored 17.
Older plans keep their original behavior.

**Moving average cost on demand.** Merged in [PR #297](https://github.com/rainerp-com/2rain-greenfield/pull/297) at `748a65b89`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49206429309). The [explicit choice](packets/BUILDER-VALUED-DEMAND-1.md)
passed signed-in publication with unpriced opening stock. The installed design used a supplied
purchase order and a posted receipt at CAD 2.50. Six units carried CAD 15.00 of cost against a
CAD 33.06 customer payment. The confirmed return restored the cost and quantity.

**Stock journals on demand.** Merged in [PR #298](https://github.com/rainerp-com/2rain-greenfield/pull/298) at `2796d018b`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49214111627). The [configured issue and return](packets/BUILDER-ISSUE-BOOKS-1.md)
also balanced inventory and cost of sales in an enrolled company after administrator setup.
Keep the quantity-only choice.

**From a signed-in design to a balanced return.** Merged in [PR #299](https://github.com/rainerp-com/2rain-greenfield/pull/299) at `c399ca84a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49221682381). A [newly published plan](packets/BUILDER-STAFF-BOOKS-1.md)
issued six units worth CAD 15.00 and reversed the journal on a full return. Setup still supplied
the purchasing route, permissions and accounts.

**Partial issues on a published plan.** Merged in [PR #300](https://github.com/rainerp-com/2rain-greenfield/pull/300) at `d52497944`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49235819759). A [per-line limit](packets/BUILDER-SLIP-LIMIT-1.md)
split six units into four and two. Each return reversed its own costs. Each slip is still
returned in full.

**Billing from a published order.** Merged in [PR #301](https://github.com/rainerp-com/2rain-greenfield/pull/301) at `b7ae26aee`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49246838659). A [new invoice](packets/BUILDER-DEMAND-INVOICE-1.md) used the
selected line amount while two units remained outstanding.

**Collect on the same published sale.** Merged in [PR #302](https://github.com/rainerp-com/2rain-greenfield/pull/302) at `31ddb6d8e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49259355619). A second [receipt proposal](packets/BUILDER-CUSTOMER-RECEIPT-1.md)
linked the payment to the new invoice. The test recorded CAD 33.06 and applied it separately.

**Settle a supplier expense.** Merged in [PR #303](https://github.com/rainerp-com/2rain-greenfield/pull/303) at `9987e74c5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49271685042). A [separate signed-in proposal](packets/BUILDER-SUPPLIER-SETTLEMENT-1.md)
created a bill and payment. Applying CAD 12.34 and CAD 20.13 cleared CAD 32.47.

**Capture the delivered rate.** Merged in [PR #304](https://github.com/rainerp-com/2rain-greenfield/pull/304) at `89760afc6`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49289736652). A [priced progress entry](packets/BUILDER-PROGRESS-RATE-1.md)
keeps the rate and currency separate from the original line. The quantity claim is reversible.

**Book the selected receipt cost.** Merged in [PR #305](https://github.com/rainerp-com/2rain-greenfield/pull/305) at `b21128938`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49302369334). The [receipt operation](packets/ORDER-COST-FIELDS-1.md)
posted seven units at CAD 3.25 and reversed the full CAD 22.75 on the supplied graph.

**See the actual cost.** Merged in [PR #306](https://github.com/rainerp-com/2rain-greenfield/pull/306) at `14509f3c4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49325605205). The [two staff reports](packets/ORDER-COST-READS-1.md)
show the inventory value and distinguish received and ordered rates on the supplied graph.

**Check the planned quantity.** Merged in [PR #307](https://github.com/rainerp-com/2rain-greenfield/pull/307) at `ce29cc27c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49370173489). [Signed-in plans](packets/BUILDER-PROGRESS-UNIT-1.md)
can require positive quantities in the linked item’s base unit.

**Select the source of a receipt.** Merged in [PR #308](https://github.com/rainerp-com/2rain-greenfield/pull/308) at `5e7427a38`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49383169169). The [receiving operation](packets/ORDER-RECEIPT-ORIGIN-1.md)
used a configured order line reference through reversal and valuation.

**Control quantities after a return.** Merged in [PR #309](https://github.com/rainerp-com/2rain-greenfield/pull/309) at `af5cc71de`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49403384792). [Two owner-created records](packets/BUILDER-PROGRESS-CHAIN-1.md)
enforced 10 confirmed less 2 returned less 5 used, leaving 3 available.


**Receive stock without an earlier issue.** Merged in [PR #310](https://github.com/rainerp-com/2rain-greenfield/pull/310) at `82d722b03`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49430280183). The [declared receipt](packets/X9-RECEIVE-1.md)
put five units into empty stock and left them unvalued.

**Publish an unpriced receipt.** Merged in [PR #311](https://github.com/rainerp-com/2rain-greenfield/pull/311) at `a58fb3df2`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49439645080). A [signed-in owner](packets/BUILDER-RECEIVE-1.md)
created the source and receipt types. Staff added five units to empty stock.

**Match the source line.** Merged in [PR #312](https://github.com/rainerp-com/2rain-greenfield/pull/312) at `60380a830`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49448139465). An [owner-created receipt](packets/BUILDER-RECEIVE-ORIGIN-1.md)
held and received the original five units.

**Reduce open supply on confirmation.** Merged in [PR #313](https://github.com/rainerp-com/2rain-greenfield/pull/313) at `fa655e728`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458187526). [The new choice](packets/BUILDER-SUPPLY-REMAINDER-1.md)
moved five from On order to On hand without changing projected stock or closing
the source.

**Use the actual price of incoming stock.** Merged in [PR #314](https://github.com/rainerp-com/2rain-greenfield/pull/314) at `37262d8c1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49469266756). [A declared receipt](packets/X9-RECEIVE-COST-1.md)
put five units at CAD 4 into stock. Issuing two left CAD 12.

**Choose actual cost in Customize.** [The signed receipt](packets/BUILDER-PRICED-SUPPLY-1.md)
received five units for CAD 20 once.

**Balance an actual receipt and issue.** The [stock engine](packets/X9-RECEIVE-BOOKS-1.md)
booked CAD 20 at receipt and CAD 8 of cost on issue.

**Publish the first accounting receipt.** Merged in [PR #315](https://github.com/rainerp-com/2rain-greenfield/pull/315) at `f9efe63e4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49478221234). A [signed-in owner](packets/BUILDER-RECEIPT-BOOKS-1.md)
built the matched receipt. Five units and CAD 20 cleared the supply plan and
reconciled with the journal once.

**Compare a charge with a posted amount.** The [calculation](packets/P2P-MATCH-CLEARING-1.md)
apportions the final cent across multiple charges and checks the remaining quantity.


**Identify the posted delivery.** The [internal read](packets/P2P-MATCH-SOURCE-1.md)
matched the CAD 20 delivery, held a CAD 5 difference and refused a sixth unit in a test.


**Follow the published supply plan.** The [delivery type](packets/P2P-MATCH-PATH-1.md)
identifies the original allocation and its cost fields.

**Preview issue and void.** The [proposed charge](packets/P2P-MATCH-ISSUE-PREVIEW-1.md)
identifies the receipt limit and the existing issue and void actions. The owner can now
receive against a plan with a rate and an amount.

**Use the saved order in the price check.** The [proposed charge calculation](packets/P2P-MATCH-VALUES-1.md)
reads the configured fields of the actual order and the posted receipt. The example charge
remains a proposal.

**Keep the price check history.** The [internal preview](packets/P2P-MATCH-EVALUATION-1.md)
retains the line amounts, movement, decision and tolerance revision used in each calculation.

**Check a stored charge.** The [internal preview](packets/P2P-MATCH-DRAFT-1.md)
now reads the saved charge and its lines against the original receipt. Staff can correct
the amount and get a new result. The fixture still supplies the linked bill design.


**Design the linked charge while signed in.** The [charge form](packets/BUILDER-CHARGE-DRAFT-1.md)
lets staff save a draft against the order and receipt.

**Check a saved owner-built charge.** Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378). The [internal check](packets/BUILDER-CHARGE-CHECK-1.md)
reads the same draft that staff saved. The posted cost determines the expected amount.
The [account check](packets/BUILDER-CHARGE-ACCOUNT-1.md) refused the right price
against the wrong supplier. Staff can [compare saved prices](packets/BUILDER-CHARGE-SOURCES-1.md)
on the selected line. The [saved comparison](packets/BUILDER-CHARGE-DIFFERENCES-1.md)
shows unit price differences and flags excess quantities across visible lines for the same receipt.
The [saved amount warning](packets/BUILDER-CHARGE-AMOUNT-1.md) compares the visible
amount with quantity times price after one rounding.
The [internal check](packets/BUILDER-CHARGE-BASE-1.md)
ties the draft base to original clearing credits and separates price differences.
A [required product link](packets/BUILDER-CHARGE-PRODUCT-1.md) lets the owner
require the same product on the charge, receipt and original request before comparing.
The [stock posting choice](packets/BUILDER-STOCK-BILL-1.md) now accepts the three
line columns in structured authoring. [A signed-in issue review](packets/BUILDER-STOCK-BILL-REVIEW-1.md)
refused to expense the receipt on an installed payable. Connect the signed-in design
choice and retain the refusal until claims can be enforced.
[The configured payable](packets/BUILDER-STOCK-BILL-MATCH-1.md) now compares
its stored product, receipt and quantity against the original source.
The [payable account comparison](packets/BUILDER-STOCK-BILL-ACCOUNT-1.md)
checks each original order against the supplier recorded on the bill. Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
The [structured payable draft](packets/BUILDER-RECEIPT-PAYABLE-1.md) reuses
the charge lines and payable header in one replayable proposal. The signed-in
test installed it as a fixture. The [signed-in proposal](packets/BUILDER-BILL-PUBLISH-1.md)
now publishes the bill over a newly published supply plan and receipt. The
saved draft matched the original CAD 20 credit with a test-supplied rule.
The [saved bill comparison](packets/BUILDER-BILL-TERMS-1.md) now uses its installed
stock, receipt and payable roles. The owner can now [save the order supplier link and rate](packets/BUILDER-BILL-SOURCES-1.md)
with the payable. This permits a locked comparison without passing those choices
again. The comparison still cannot issue a bill or consume receipt value.
The [locked review](packets/BILL-REVIEW-IDENTITY-1.md) can detect a changed
receipt balance even at the same price. Issue confirmation must bind that
review to the journal before a stock bill can consume the receipt. Merged in [PR #322](https://github.com/rainerp-com/2rain-greenfield/pull/322) at `fe2d9131d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49627764444).
The [internal issue proposal](packets/BILL-ISSUE-REVIEW-1.md) checks both accounts
and each line on an exact untaxed bill. Staff still need to see and confirm it.
Issue must recheck it and record the journal and receipt claims together.
The [database split check](packets/BILL-DRAFT-SPLITS-1.md) reads quantities
from stored lines and requires each share to match the original credit. Merged in [PR #323](https://github.com/rainerp-com/2rain-greenfield/pull/323) at `a2969b6ab`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49656638686).
A [signed-in issue attempt](packets/BILL-STAFF-COST-1.md) now shows the exact
receipt cost on a refused expense when staff have access. It checks cost only.
A review for posting still needs to check the supplier and order.
The owner [published a payment type](packets/BUILDER-BILL-PAYMENT-1.md) against
that existing bill. Issuing and then paying the bill remain separate checks.
A [private claim test](packets/BILL-STAGE-ISSUE-1.md) used the exact receipt
once and restored it on rollback. The issuer still needs to write the journal
and the claim in one approved transaction and prove the corresponding reversal. Merged in [PR #325](https://github.com/rainerp-com/2rain-greenfield/pull/325) at `3527a3fb3`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49722950834).
The [database allocation](packets/BILL-CLEARING-RELIEF-1.md) agrees with the
TypeScript engine on 41,165 partial splits including balances after simulated
voids. The caller still supplies the open balance.
The [receipt history](packets/BILL-CLEARING-HISTORY-1.md) now feeds the
internal preview in the same statement as the receipt. The test staged earlier
bill splits and voids inside a transaction that could not commit. [Receipt reversal](packets/BILL-RECEIPT-RETIREMENT-1.md) now refuses while any
bill line still consumes the receipt. The stock test used a temporary bill line. Merged in [PR #319](https://github.com/rainerp-com/2rain-greenfield/pull/319) at `432d6bca4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49543051595).
The [bill balance check](packets/BILL-RECEIPT-BALANCE-1.md) locks the receipts
in stock order and reads their balances after waiting. Merged in [PR #320](https://github.com/rainerp-com/2rain-greenfield/pull/320) at `b4643dd7a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49574528677). The [payable recheck](packets/BILL-PAYABLE-RECHECK-1.md)
reads the saved lines under lock and verifies each allocation against the database. Merged in [PR #321](https://github.com/rainerp-com/2rain-greenfield/pull/321) at `45dbec3bc`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49604542942).
Publish the match binding, apply approvals at issue and reconcile the journal
and its mirror. Retain the stock posting refusal until the live claim and its
reversal can be recorded.


**[Correct a mistaken sale](packets/BUILDER-SALE-CORRECTION-1.md).** Returning the two shipments
left the CAD 33.06 collection intact. Releasing the allocation and voiding both
documents separately restored the original accounts.

**[One company from supply to sale](packets/BUILDER-STOCK-CYCLE-1.md).** Merged in [PR #317](https://github.com/rainerp-com/2rain-greenfield/pull/317) at `909f5ce0f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49507737655). The owner published
dispatch first and added receipts to the same release. Ten units cost CAD 25 on arrival.
Six units shipped and came back. The books kept the CAD 33.06 payment applied until a
separate correction. Supplier billing against the receipt, reservations, refunds and signed-in
setup of permissions and accounts remain open.
The [reservation selector](packets/BUILDER-RESERVE-SOURCE-1.md) can now identify
eligible outgoing order lines from released demand and stock choices.
Bind these columns to storage before offering a staff action to hold stock.
The [refund definition](packets/BUILDER-CUSTOMER-REFUND-1.md) pairs a cash refund
with a posted credit for the same customer. Next, verify that staff can submit
and approve the definition before testing disbursement and reconciliation. Merged in [PR #324](https://github.com/rainerp-com/2rain-greenfield/pull/324) at `bf741045a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49701016432).

The [incoming order comparison](packets/BUILDER-INCOMING-MATCH-1.md) checks the configured fields
and amounts. A progress undo goes to Draft. Bill voiding must retain the Void state. Keep both
guards intact while connecting delivery claims to the financial posting and reversal.

**Partial progress and payment evidence.** The [decimal line choice](packets/BUILDER-FRACTIONAL-1.md)
and [linked progress record](packets/BUILDER-PROGRESS-CHOICE-1.md) passed staff publication.
[Confirm and reopen](packets/BUILDER-PLAN-PROGRESS-1.md) use the original line. Neither changes physical stock.
A [separate payment test](packets/BUILDER-LINE-BILLING-1.md) settled a charge on a configured
outgoing request. Both open balances and receivables reached zero. The request used an installed
configuration with test grants. Next, use posted receipts and shipments to reduce the planning
quantities, distinguish item base units from freely entered units, and connect the corresponding
payable path. Keep both end-to-end counts at zero until the stock and accounts reconcile on
the same owner-created documents.

The [supplier expense test](packets/BUILDER-PAYABLE-PROBE-1.md) settled a separately entered
CAD 32.47 payable. Generating a stock bill from the incoming request remains unavailable.
The current generation rule deliberately accepts receivables only. The next stock bill work
needs to match order and delivery lines before issue, use the receipt clearing account and
restore the original claim on reversal. The [browser check](packets/BUILDER-DECIMAL-BROWSER-1.md)
now addresses the renamed line field and checks both primary quantity choices.

**[Stock field selection](packets/ORDER-FIELDS-RUNTIME-1.md) merged in [#289](https://github.com/rainerp-com/2rain-greenfield/pull/289).**
The released receipt and shipment definitions select their own item, unit and quantity fields.
The test reconciled seven received and three shipped to four on hand. The supplied document graph
still needs to be replaced by records and relationships an owner can create through Customize.

**[Shipment accounting](packets/ORDER-SHIPMENT-BOOKS-1.md) merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292).** A release with renamed actions
received seven units at CAD 3.25 and shipped three. The focused checks verified CAD 9.75
of cost, CAD 13 of inventory and unchanged receipt clearing. Full reversal restored the
original balances. The next step is to choose the actions and accounts through Customize.
The full run now places fulfillment on shard 81 after repeated inventory posting timeouts.

**Signed-in authoring.** [Saving a draft](packets/BUILDER-DRAFT-2.md) merged in #285 after
the [unit suite split](packets/UNIT-THROUGHPUT-1.md) merged in #287. A proposal leaves the live record unchanged.
[Review](packets/BUILDER-REVIEW-1.md) and [submission](packets/BUILDER-SUBMIT-1.md) passed locally.
A separate account approved with a test passkey. [Pending changes](packets/BUILDER-PENDING-1.md)
exclude competing submissions. [Recovery](packets/BUILDER-RESUME-1.md) reused the approved storage work
after an interruption before the live switch. The [field selector](packets/BUILDER-FIELD-TYPES-1.md)
merged via [PR #290](https://github.com/rainerp-com/2rain-greenfield/pull/290). It previews text, whole numbers, dates and yes-or-no fields on the signed-in test host.
The [hosted runs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49109061270/job/151064511685)
confirmed text publication and recovered an approved whole-number field after an interruption.
[PR #291](https://github.com/rainerp-com/2rain-greenfield/pull/291) merged the generated entry path and [runner change](packets/POSTING-RUNNER-1.md).
In the [linked record test](packets/BUILDER-DOCUMENT-1.md), a second person approved publication.
The author then [entered and reopened](packets/BUILDER-DOCUMENT-ENTRY-1.md) a document with
a required parent and [typed lines](packets/BUILDER-LINE-FORMATS-1.md). The test granted access
to the new type explicitly. The signed-in author also chose a required
[line link](packets/BUILDER-LINE-REFERENCE-1.md) and selected [Take from stock](packets/BUILDER-STOCK-CHOICE-1.md).
The focused test verified the stored Item and Location and the approved confirmation rules.
The [confirmed issue](packets/BUILDER-DOCUMENT-ISSUE-1.md) and both cost choices are on main.
The staff test reduced 20 to 3 and matched the two posted movements. The [cost choice](packets/BUILDER-STOCK-VALUATION-1.md)
passed signed-in publication and confirmed an issue after recovering the previous release.
The signed-in authoring of separate incoming and outgoing plans merged in [PR #293](https://github.com/rainerp-com/2rain-greenfield/pull/293). The [staff stock list](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49151057783)
showed 10 on order and 6 committed, projecting 4 units. Cancelling demand and closing supply
returned the projection to zero. The [plan definitions](packets/BUILDER-ITEM-PLANS-1.md)
also work with an [independent header link](packets/BUILDER-DOCUMENT-HEADER-1.md).
The signed-in test saved a supplier or customer, location, item, quantity and exact unit rate
on each side. Next, receive or ship against those same lines and reduce the open quantities.
The [money field](packets/BUILDER-LINE-MONEY-1.md) stores entered amounts and their shared currency.
The compiler can select one of those fields for invoicing. A [separate billing test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49165778158)
settled the selected amount with matching journals in a preconfigured test company.
The signed-in author still needs to configure invoicing and collection.
The [whole return](packets/BUILDER-STOCK-RETURN-1.md) restored 17 units against the original issue.
A stock slip alone does not settle a commercial order. Keep the next receiving and shipping
work tied to the owner-selected lines, remaining quantities and posting roles.
[Shard 88](packets/BUILDER-PLAN-RUNNER-1.md) runs the staff plans separately after the commercial
suite hit its time limit. The [combined matrix passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155630213).
The restricted pilot writer, signed rollback and both commercial cycles remain open.

**[Owner dashboard](owner-dashboard.md) · December 13.** A fresh local demo activated six
change sets through the Customize service. The [rehearsal](audits/RENTAL-CUSTOMIZE-GAPS.md)
verified delivery, check-in, inspection, a repair, two draft invoices and a confirmed parts withdrawal.
Signed-in authoring from blank remains open. Prioritize that proof alongside custom purchase and
sales orders with reusable stock and accounting actions. Keep business-specific names in examples.
Use the dashboard to distinguish demo evidence, supplied functions and pending candidate work.

**Merged — [TRAIN-11](packets/TRAIN-11.md)** at [554f37e60](https://github.com/rainerp-com/2rain-greenfield/pull/282).
[Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49061762902) passed. Pricing, quantity caps, line billing,
time totals, scheduler recovery, Location declarations and signed-in field preview landed.
The receiving and shipping readers can follow renamed order links in tests. A custom request
can generate a supplied purchase order. Replacing it through receipt and posting remains open.

**Merged — [ORDER-ACTIONS-1](packets/ORDER-ACTIONS-1.md)** at [df33533f1](https://github.com/rainerp-com/2rain-greenfield/pull/284).
All eleven actions use one lookup for the exact authorized operation and target. [Staff draft access on retry](https://github.com/rainerp-com/2rain-greenfield/pull/283)
merged first. The [signed-in draft form](https://github.com/rainerp-com/2rain-greenfield/pull/285) keeps approval and activation separate.

**Merged — [ORDER-BINDINGS-2](packets/ORDER-BINDINGS-2.md)** at [188cbf4d0](https://github.com/rainerp-com/2rain-greenfield/pull/286).
Two action sets per engine select independent records in storage tests. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080448641) passed.

**Merged** — [Order actions and purchase reversal](https://github.com/rainerp-com/2rain-greenfield/pull/288) at [692acd7f9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49099731645).
[Released order actions](packets/ORDER-RELEASE-1.md) select eleven renamed operations. [Inventory tests](packets/ORDER-STOCK-1.md) used
those operations to receive seven, ship three and reconcile four on hand, including retries.
[A configured purchase receipt](packets/ORDER-STOCK-BOOKS-1.md) posted CAD 22.75 exactly once.
Its [full reversal](packets/ORDER-STOCK-REVERSE-1.md) cleared stock, inventory value and the original clearing claim on retry.

**Active** — [Shared stock cost allocation](packets/INV-ENGINE-ALLOCATE.md) passed local comparisons against the prior implementation.
The [shared implementation](packets/INV-ENGINE-SHARE-1.md) passed the module guard. The [costing engine](packets/INV-COST-MIRROR-1.md)
refuses reversal while later issues remain outstanding. [Stock line fields](packets/ORDER-STOCK-FIELDS-1.md)
passed the [combined compiler test](packets/ORDER-FIELDS-COMPILE-1.md).
[Released field selections](packets/ORDER-FIELDS-RUNTIME-1.md) now drive both stock posts in a local database test.
Expose those choices in signed-in authoring, including the order links, states and posting rules. Prove the shipment journal and reversal against the original movements. These tests use supplied records, master data and permissions. Owner setup from
blank and both complete reconciled cycles remain open.
Continue the owner-built purchase and sales cycles in parallel with signed-in publishing.
Keep the combined issue and application screen pending until it presents the target in
the approved review. Ask Astra directly for bounded reviews.

| Gap | Reuse and next dependency | What proves the gap is closed |
|---|---|---|
| 1. Bind records to engines | Prove pricing first, then bind roles per document instance. Preserve historical retries. | A user builds a service order from scratch and gets the correct dated list price and evidence, alongside the supplied order. |
| 2. Line progress | Extend P2P-2's declared caps and reductions to owner-configured lines, including returns and corrections. | Receive ten, return two, bill five. The line shows three billable and refuses four under concurrent requests. |
| 3. Document conversion | Reuse X5-DOCGEN-2/3 on TRAIN-9 after the current accounting integration. Connect the open quantities from gap 2. | Combine two jobs on an invoice, split a partial quantity and retry without a duplicate. |
| 4. Stock and ledger effects | Use TRAIN-10's accounting work. Resolve the transaction boundary in PARTS-FROM-STOCK-S2 before automatic stock moves. Bind roles from gap 1. | A custom document reserves, receives or ships and posts once. Reversal reconciles stock and accounts, including after remapping. |
| 5. Operational totals | TIME-TOTALS-1 follows TRAIN-9's billing changes. Add costed stock and invoice facts as those bindings land. | A parent shows approved hours, actual cost and billed amounts. Corrections and voids change totals exactly once. |
| 6. Recurrence and approvals | Verify SCHED-2b, then expose repeat rules, delegated approval steps and explicitly authorized actions. | A missed cycle recovers once, waits for the right approval and cannot run after authorization is revoked. |
| 7. Extend and replace supplied types | PKG-CHAIN-1 proves shared Location expansion. Follow with an enforced dependency boundary and unambiguous binding instances before copying transactional records. | An owner extends lines and relationships, copies a type, upgrades the original and can reverse a historical transaction. |

**Integration order.** TRAIN-8, TRAIN-10, TRAIN-9 and TRAIN-11 landed in that order.
Work on action bindings is independent of the staff approval path.
The November and September entries below are background for this queue.

## TRUNK AND THE SIX-WEEK TEST — 2026-11-14 (owner rulings R1 and R2)

- **R1, "Yes, write week 1":** `packet/INTEGRATION` becomes `main`'s trunk, superseding PR #29's "do not merge". ADR-0066's re-baseline (ruling I1) now stands on `main`; pre-tenant mode holds; a dev database built from an older lineage runs `dev:reset`. Record: [INTEGRATION](packets/INTEGRATION.md); the first read's prompt: [ruling note](rulings/2026-11-15-review-after-merge.md).
- **R2, feature freeze until the week-6 decision:** no new distributor features, no nav relabeling, and the parked set is not folded in: UNITS, SPECIAL-ORDER + DROP-SHIP, STOCK-COUNTS, RETURNS, RETURNABLE-ASSETS, LOCATIONS-2, PRs #32-#34, the item page (I-V1).
- **The six-week test.** Week 1: the trunk. Weeks 1-2, the agent: the five tools over existing operations; ten real-model tasks; record the success rate and the cost per completed task. Weeks 2-5, customization: a new record type, field, choice or layout is AI-drafted, compiled, shown to the owner as a plain diff, approved, activated, and one click rolls it back. **Week 6, decide:** a non-developer gets a new record type live in under ten minutes, rollback works, nothing else breaks, and the agent completes at least 8 of 10 tasks.
- **Week-6 evidence, 2026-11-17 (the decision is the owner's).** Customization: a scripted plain-English request for an Equipment record type reaches a live record in 45.2 s (bound 600 s) and rolls back in 2.9 s. AGENT tasks pass while it is live and after the rollback. Four review rounds' fixes are merged, and main CI is green at `5f969dfd` ([result](evidence/2026-11-17-customize-week6-rehearsal-after-fixes.md); review chain in `review-log.md`). Agent: 9 of 10 on `main` (`5160f461`, USD 0.17 per completed task). AGENT-3's unmerged branch scores 10 of 10 twice at USD 0.085 and median 18 s; its held-out set has not run. Not yet shown: the Customize screen (slice 3, integrating), or a non-developer doing it by hand.
- **After the owner tried it, 2026-11-17: the daily loop comes first.** He called the UI/UX "horrifying" and wants the purchase order → inventory → sales order loop at the quality of PaneFlow (an example, not a copy). The plan is [loop-ux-plan.md](loop-ux-plan.md): phase 1 completes the loop in the current renderer ([LOOP-1](packets/LOOP-1-charter.md)); phase 2 is a look he chooses from mockups; phase 3 is interaction; then the customized upgrade, activation recovery and sign-in. An independent architecture audit is at [program-reviews/2026-11-17-architecture-audit.md](program-reviews/2026-11-17-architecture-audit.md).
- **Speed rules.** One trunk. A branch merges within two days or is dropped. CI green is the gate; review reads the trunk after the merge (`AGENTS.md` §4, amended 2026-11-15). Heavy evidence (expected-red controls) only for silent-harm claims.
- **Stage state, stated plainly.** G3 is at 14 of 17 gate criteria (`rulings/g3-completion.md`); the trunk packet claims no stage gate. The agent packet is chartered: [AGENT](packets/AGENT-charter.md), 2026-11-15. The customization packet is chartered in parallel (no shared mount chain): [CUSTOMIZE](packets/CUSTOMIZE-charter.md), 2026-11-17; slice 4 (AI drafting) follows AGENT's adapter onto `main`. The office-assistant packet is chartered: [AGENT-3](packets/AGENT-3-charter.md), 2026-11-17 (web panel, screen context, act-then-undo, a guarding eval).

---

## OPERATING MODEL — rewritten 2026-09-04 by user ruling. Read this and stop reading.

`AGENTS.md` is the doctrine and it is now short. The rules that matter for this file:

1. **The BUILD agent owns a vertical end to end and integrates it itself on CI
   green when no review arm is owed** (corrected 2026-09-05); the user tests at each
   slice's "Test it yourself"; stops only on the STOP list (`AGENTS.md` §3).
   Verticals are never split for review size; parallelism is by dependency, not
   by file lease.
2. **CI green at the pushed SHA is the acceptance matrix.** No local matrix, no lock.
3. **Nothing waits for a review** (amended 2026-11-15): a vertical merges on CI
   green; one read of the trunk's Critical diff is owed by trigger (`AGENTS.md` §4).
4. **Pre-tenant mode** (ADR-0066): a refused storage transition is a re-baseline,
   not an enabler packet.
5. **Records are one page; rows are one line; the doctrine is frozen until
   2026-10-04.** A finding that blocks nothing is one line in
   [current-plan-archive.md](current-plan-archive.md), *Filed during the freeze*.
6. **Nobody is a relay.** The orchestrator is opened for three jobs — charter, the
   one Critical adjudication, stage-boundary review — and edits directly when open.
   The user pastes only a Critical review prompt and its verdict. Writers and
   reviewers read `docs/architecture/posting-kernel-guarantees.md`, not the records.

The 2026-09-01 QUEUE FREEZE and the previous operating model are in the archive; their
substance survives in the rules above.

**Selected 2026-09-15: RAIN-ORDER-ENTRY** — workspace interaction completion (owner charter after the product-parity audit) at executable `d9eca60a1d4ddbac6d69aaf323e53fc423b5721a` on `packet/RAIN-ORDER-ENTRY` (PR #6), stacked on PR #5 at `3830f95`, over audited `35e3eaa1`: working Inventory destinations, role-eligible pickers and policy-aware quick create; pickers answer in place (ADR-0036 behaviour 7) without reloading the order; declared choice/derived/decimal controls in Tasks, receiving included; [draft handoff and test-it-yourself](packets/RAIN-ORDER-ENTRY.md). FORM-1..4/PAGING, editor F1/F2/F3 and Task P1/P2 preserved; ONLINE review complete (round 2 closed D1-D5, no new production defect); fresh CI / owner acceptance pending. BUILD stops at draft PR, no integration or deployment. PR #5 and its closed P1/P2 and retained demos remain the dependency.

## Where we are — 2026-09-04

| stage | state |
|---|---|
| G0, G1 | complete |
| G2 | complete in substance (party, catalog, location, composed app, forms, pickers) |
| G3 | inventory alpha: 14 of 17 gate criteria met (`rulings/g3-completion.md`); posting kernel hardened by `posting-kernel-admission` and `enum-widen` on 2026-09-04 |
| G4 | purchase order accepted; RECEIPT and scoped AUTH landed through PR #1 at `c30e951`; SALE order intent landed through PR #3 at `4c058aa`; SALE-FULFILLMENT landed through PR #4 at `44bef7a`, Critical arm closed and all seven CI jobs green. No production-authentication claim |
| G5–G8, N1–N7 | not started; no agent package, no customization engine |

Plan §13: 21 of 38 work packages done. The office-worker loop — receive and ship — is
the near-term end. Everything below is ordered toward it.

## The critical path — 2026-09-04

**RECEIPT/AUTH bridge result (2026-09-05):** RECEIPT and the scoped AUTH evaluator/bindings landed together through PR #1 at `c30e951` by owner-authorized integration. No final independent approval was reissued, and local-demo authorization is not a claim of production authentication. The former pending wording is therefore not a dependency blocker for SALE. [Owner coordination](https://github.com/AnserBeg/2rain-greenfield/pull/1#issuecomment-5549264574).

The landed tree includes exact AUTH correction `9d70c749752006ab21d1b9df9516b1cb7b491df3`; accepted-through-0024, AUTH 0025 and RECEIPT 0026/0027 remain stable. This records the actual integration baseline, not an independent approval or production-authentication claim.

| step | vertical | lane | contents | review |
|---|---|---|---|---|
| 1 | **RECEIPT** | BUILD | landed through PR #1 at `c30e951` with scoped AUTH by owner-authorized integration; limitations above remain explicit | no new approval inferred |
| 2 | **SALE-FULFILLMENT** | — | **integrated at `44bef7a` (PR #4)**, reviewed candidate `d8f8d64`: exact reserve/release, partial shipment posting, correction/reversal, safe cancellation/closure, derived stock/order progress and exact-parent packing document | done — Critical arm closed; hosted run `34643875446` attempt 2 passed all seven jobs |
| 3 | **AUTH** | BUILD | scoped evaluator/bindings landed at `c30e951`; production authentication and remaining hardening stay separate future scope, not a SALE dependency | one arm only if trust substrate changes |
| 4 | **AGENT** | BUILD | plan §13 A-01..A-03 over the loop above | one arm if it writes through the posting kernel |
| ∥ | SUPPORT | SUPPORT | program reviews at stage boundaries; rulings; the `first-tenant` ruling when it comes; small correctives on paths BUILD does not hold | — |

Rows that still decide whether a CI result can be trusted stay visible below:
`container-pressure-forges-outcomes` (moot under CI runners),
`review-record-gate-covered-by-any-later-record`. Owned-by-step rows:
`purchasing-requires-inventory`, `posting-writer-coverage-is-declared-not-observed`
(closed by `posting-kernel-admission`; row retained one cycle), `7` (step 3).

**Retired from the path on 2026-09-04:** `posted-stock-honesty` as a separate packet (folded
into RECEIPT); `PUR-2 remainder` as a separate packet (folded into RECEIPT); `SAL-1`/`SAL-2`
as two packets (one SALE vertical); the PUR-2c re-charter (its scope is RECEIPT's first
half; its record and stop remain the source for the enum measurement).

## DIAL B — the factory tripwire tripped, and it is answered here (2026-09-01)

The 2026-08-20 program review armed a falsifiable test at `PUR-1` + `SAL-1`: count platform
packets beyond the chartered posting-family work — **≤2 supports the factory claim, >4
reopens the goal question.** Counted on `main` on 2026-09-01, before `SAL-1` is even
chartered, with `PUR-2a` as the chartered posting-family work:

| # | platform packet since `PUR-1` | why it was needed |
|---|---|---|
| 1 | `posting-error-shape` | review corrective R8 |
| 2 | `record-claim-fidelity` | review corrective R1 |
| 3 | `relation-requiredness-relaxation` | v1 storage planner could not widen a released relation |
| 4 | `posting-writer-inventory` | verification seam PUR-2a's ninth round found |
| 5 | `PUR-2b` | version an already-released posting contract |
| 6 | `ENUM-WIDEN` (in flight) | v1 storage planner cannot widen a released enum |

**Six. The tripwire is tripped, and the question is answered now rather than carried to
`SAL-1` as an open debate.**

**RULING — the GOAL is kept; the CLAIM is narrowed to the review's own fallback.**

> Ordinary modules are data: Catalog, Location and `PUR-1` were authored with zero
> press changes and that stands. **Specialized code — posting families, storage
> transitions, release verification, authorization — is governed, compiler-visible
> platform work that is extended once as a reusable capability.** The factory claim is
> made for ordinary module variation only, and it is not re-tested against the cost
> of building the platform's first instance of each specialized class.

**Consequences, so the ruling executes rather than sits:**

- Platform packets on the purchasing path are **expected, not evidence of failure**, and
  are not counted against the goal again. Rows 3, 5 and 6 above are each the first
  instance of a storage-transition class the planner will reuse; that is the narrowed
  claim working as stated.
- `5g3-prog` (the inventory-ledger program review) inherits this as its Dial B starting
  position. It asks the **APPROACH** question only — is the packet-and-review method the
  right way to reach the narrowed claim at the measured cost — and does not re-open the
  goal.
- The tripwire is **re-armed at `SAL-1` + `SAL-2` acceptance** with the narrowed claim as
  its subject: platform packets that are a *second* instance of an already-built class
  count; first instances do not.

**Addendum 2026-09-01 — `5g3-prog` arm 1 (Codex) took the narrowed claim as given and
returned ADJUST on approach:** keep the method, add a cross-layer admission map before
each specialized family, stop after the second BLOCK in one defect class, and cap
enablers so the next merge after the current two is receipt code. Actions 1 and 3 are
adopted (the `posting-kernel-admission` packet and freeze rule 6); action 2 is proposed
to the user. Record: [2026-09-01-inventory-ledger.md](program-reviews/2026-09-01-inventory-ledger.md).
**Converged the same day: the Fable arm, independently, also returned ADJUST** — the method's cost came from its own rules not executing — and added three corrections: declare the band per family in the charter (adopted), archive `review-tiers`' dated sections (applied), and gate the round-three continuation criterion (proposed with arm 1's two-BLOCK stop). Six corrections reconciled in the record, §C.3.

## PROGRAM REVIEW — 2026-08-20, DONE. Read this before assuming one is due.

**The first-office-worker-slice program review is COMPLETE**, two arms converged, recorded
at [`program-reviews/2026-08-20-first-office-worker-slice.md`](program-reviews/2026-08-20-first-office-worker-slice.md)
against `7e1c815`, with a ledger pointer row. **Do not treat the fan-out trigger as
pending — it fired and was discharged.**

**A DIFFERENT program review is still open and is not this one:** row `5g3-prog`, the
major-correctness-domain review for the inventory ledger. **A lane reading only the queue
mistook that row for the fan-out trigger on 2026-08-20**, which is exactly the failure
this section now prevents.

**Recorded as an orchestrator error:** the review was written, committed and pushed, and
**the queue was never told.** That is finding **R1 of the review itself** — a record
outliving its truth — committed two hours after writing the finding. **The instrument that
would have caught it is R1's own `check-records.sh`, which is not built yet.**

## R-ROW SEQUENCING — ruled 2026-08-22. The R rows ARE the work before purchasing.

**The TRIAGE (now in [current-plan-archive.md](current-plan-archive.md)) is dated 2026-08-13 and predates the program review by a week.** It is
still correct about Tier 1 (all eight rows accepted) but it is NOT the current work list.
**The 2026-08-20 review's R1–R13 are.** Seven of them had no queue row at all until this
section existed — which is R1's own failure class, and the review predicted it: *"The
lesson recurred as an instance of itself."*

**Kept deliberately compact per R12.** Detail lives in the review; this is the sequencing
ruling and the status, nothing else.

| R | what | ruling | status 2026-08-22 |
|---|---|---|---|
| R1 | Record layer ungated (R12 folded in) | **CLAIM HALF DONE; the staleness half is re-chartered** | `record-claim-fidelity` **accepted 2026-08-23** — five REVISE rounds, then SPLIT. Ships the `ux-picker` r3 detector (a record's claims observed against its frozen tree) plus ledger id uniqueness. **ADR ratification staleness, routing resolution and owning-table identity were RETIRED, not shipped** — each tried to observe facts that live in prose and each was defeated by an unwritten spelling; they are routed to `record-marker-schema`. Orchestrator sweep done `ba4304d`. **The declaration block is MANDATORY from 2026-08-24** — `mission-cadence`, "The declaration block" — so the gate now covers every packet whose diff touches executable content rather than only the one author who opted in. Its live coverage was one record until that line landed. **The `git-workflow` docs-are-executed correction landed the same day**, splitting the exclusion list into the two questions it had been answering with one command: which paths a packet must declare (unchanged), and whether a reviewed suite may be carried forward past a narrative commit (no, for `test:architecture` and `pnpm format`, which read narrative). `AGENTS.md` §6's restatement is corrected to match, so the two copies cannot drift. **Both were the orchestrator's obligations and both are now closed.** |
| R2 | Control verification missing | **running, not a PUR gate** — but PUR-1's charter must REQUIRE the gate; the measured convergence is 2 rounds with it vs 4–7 without | `expected-red-gate` at `b4c2767` |
| R3 | Two armed traps the template copies | — | **DONE**, `web-refusal-taxonomy` merge `0c08412` |
| R4 | Gate-invisible scope evaporates | **RULED 2026-08-22 by the user: sequencing devolves to THIS FILE.** The plan §1.1 now claims scope, architecture and completion only. Stage-gate evidence documents are NOT revived, so **every packet charter must name gate-invisible deliverables as explicit acceptance criteria** — that is now the only thing between declared scope and silent evaporation | **CLOSED.** Plan amended; `PUR-2`'s charter owes its read models as named acceptance criteria |
| R5 | Press-law gate makes a false claim | **BEFORE `PUR-2`.** §7.16 requires PUR-2 to prove the catalog is the exact active-release artifact; a fail-open press-law gate cannot hold that | `press-law-splice` **ACCEPTED on main at `c6418b6`; matrix `1ef547c`** |
| R6 | Browsable balance mispriced | — | **DONE**, `stock-balance-read-model` accepted |
| R7 | Every production policy gateway returns ALLOW | the SALE dependency is satisfied by the scoped evaluator/bindings landed at `c30e951`; production authentication remains outside this claim | **dependency closed for SALE through PR #1; no production-authentication claim** |
| R8 | Posting-error classification sniffs any `code` | **HARD PREREQUISITE OF `PUR-2`** — now satisfied | **DONE**, `posting-error-shape` accepted: integrated `a69e1af`, `FULL_MATRIX_PASS_SHA=107f6803`. The guard admits only `/^[0-9A-Z]{5}$/u`, so a foreign `code` keeps its own identity instead of becoming `INVENTORY_POSTING_STORAGE_REJECTED`. **The residue is routed, not closed:** a SQLSTATE-SHAPED foreign code (realistically `EPIPE`) is still admitted, shape cannot exclude it, and closure is provenance-based — owned by `posting-error-provenance` (`c6cce1c`), ruled not to block `PUR-2`. |
| R9 | Container pressure forges outcomes | **cheap half before any acceptance matrix we intend to trust.** Wrong outcomes, not slow ones. Currently moot — Docker does not start on this machine | not started |
| R10 | Version-cut hygiene + false comments | **comments: opportunistic, zero byte risk. Predicates: before a v6 cut, which PUR does not make** — delay | not started — **verified still live** at `protocol.ts:15`, `compiler.ts:1232`, `normalize.ts:2236` |
| R11 | Trust substrate is write-only | **delay to G4 chartering** (review's own ruling) | deferred |
| R13 | Batched smalls | **delay.** The lifecycle-precondition item is archive/restore-only (`component-registry.ts:1142` hardcodes the intent); PUR-1's release/cancel take the operation path ADR-0051 already settled. **Name it in PUR-1's charter as a trap not to copy** | not started | **UPDATED 2026-08-22 by `PUR-1`, and the delay ruling still holds but its premise has moved.** The lifecycle-precondition item is no longer only latent: `renderLifecycleForm` picks `record.archived ? 'restore' : 'archive'` and never consults the operation's precondition, so a RELEASED, CLOSED or CANCELLED purchase order renders "More actions -> Archive" and the press fails with `MODULE_OPERATION_PRECONDITION_REFUSED`. `PUR-1` did not fix it and did not inherit the pattern -- its four transitions take the ADR-0051 operation path and the command bar evaluates each precondition -- but mounting a guarded document is what makes this row OPERATOR-VISIBLE rather than structural. `Edit` is unaffected; `operationAvailableForRecord` does evaluate. The same defect already applies to `stock_count`, so this is a new instance rather than a new defect.

**Net: nothing hard-gates `PUR-1`.** `R8` and `R5` gate `PUR-2`; `R4` gates PUR-2's
chartering; `R7` gates `SAL-1`. Everything else delays with a reason stated above.

**R1's gate is built, SPLIT, and ACCEPTED — `record-claim-fidelity`, integrated `bcb8c40` on
2026-08-23.** `scripts/check-records.sh` plus
`test/architecture/record-claim-fidelity.test.ts` observe a packet record's claims against
its frozen tree — the declared head owned by that packet's own `Packet:` commit trailer,
every claimed path really different between base and head, every claimed symbol really
declared there, no undeclared executable path — plus ledger id uniqueness. Fifteen
diagnostics, fifteen controls, 16/16 per report site. See the
[packet record](packets/record-claim-fidelity.md) and the [ledger row](ledger.md).

**Rounds 1-5 all returned REVISE, and the fifth ruled the split.** ADR ratification
staleness, routing resolution and owning-table identity are **retired, not shipped**. Each
tried to observe facts that live in prose, and across four rounds each produced the same
finding shape: a reader walking past a spelling nobody had written a case for. Measured in
round 5 — `will be ratified after X is accepted` bound the wrong packet silently, and a
soft-wrapped `routed to` never entered the scanner at all. **A gate whose terminal state is
reached only by matching another finite list of English is not terminal**, which is round
4's convergence argument withdrawn under measurement.

**NEW ROW — `record-marker-schema`. Tier 1 for the record layer, and it owns what was
retired.** Give ADRs a machine-readable governing status and ratification packet
(frontmatter), and owning tables an explicit marker; then re-express the three retired
assertions against that schema rather than against English. Needs `docs/decisions/**`
across 58 files plus the inventories, so it is its own lease and its own packet.
**Filed here because R1's own lesson is that a recorded finding with no owning row is a
disposition with no executing gate** — and the cost of not doing it is explicit: **R1's
headline stale-ratification finding is ungated again.** The eleven live instances were
corrected under the orchestrator's bridge, so the tree is clean today; nothing stops the
twelfth.

**OWED TO THE ORCHESTRATOR, and neither is a lane decision.**

1. **`docs/**` is an executed gate input while `git-workflow` still excludes it as never
   executed.** Measured: a docs-only commit repointing the declared head to forty zeroes
   leaves the identical-tree command EMPTY while `test:architecture` REDS. The lane removed
   the false claim from its source and re-runs `test:architecture` rather than claiming
   carry-forward, but the general rule is doctrine and `.agents/skills/**` is fenced out of
   the charter. **Round 5 ruled that acceptance must not precede this correction.**
2. **Tier.** Chartered Behavioral; all four review arms rule Critical. Round 5 also ruled
   the out-of-sequence Fable arm the wrong process call — it counts as additional review,
   and a fresh Codex arm is owed before any confirm.

**One thing is flagged and not corrected**, because the bridge covers status lines only:
ADR-0034's *"What this ADR does not yet implement"* still defers the enforcement half
behind `G3-P5`, which the ledger also records as accepted, and `inventory-form-anatomy`
records building on *"ADR-0034's existing predicate carrier"*. Confirming that is a
measurement against `module-runtime-interpreter.ts`, and this gate reads the governing
status rather than the body.

**Still not built, and named so it does not rot:** the declaration block is **optional**.
Making it mandatory is a `mission-cadence` edit that belongs to the orchestrator and lands
after this gate, and until it does, a packet that declares nothing is checked against
nothing.

## Active queue — frozen rows only

Verbatim rows from the pre-freeze queue that sit on the critical path. Their history is
unchanged; every other row is in [current-plan-archive.md](current-plan-archive.md).
| # | Packet | Tier | Why here |
|---|---|---|---|
| 5g3-prog | **Major-correctness-domain program review for the inventory ledger** | Program review | **CONVERGED 2026-09-01 — two arms, both ADJUST; see [the record](program-reviews/2026-09-01-inventory-ledger.md).** **Created 2026-07-30. `G3-P3`'s re-review flagged this as now due; the orchestrator read the deferral text and rules it due after `G3-P5`, not now.** `G3-P2b-2.md:332-335` defers the major-new-correctness-domain trigger with a precise condition: it fires once *"the serializer, negative-stock evaluation, immutable fact, **and read reconstruction** compose."* Three of those four exist on main after `G3-P3` — the per-stock-identity serializer, negative-stock evaluated inside the posting transaction against serialized state, and the append-only movement fact. **The fourth does not**: read reconstruction is `onHand`, which is `G3-P5`. Firing the review now would examine a correctness domain with a write path and no read path, and the composition question — whether a balance reconstructed from posted movements agrees with what the ledger serialized — is the most valuable thing such a review can ask. **Scheduled after `G3-P5` is accepted and before `G3-P6b`'s agent journeys**, so the review's findings can still shape the write surfaces rather than arriving after them. Two-arm, both arms reading the composed path. **Seed questions, from what this program already learned the hard way:** does a balance computed as of an effective instant agree with the frozen same-instant tuple, given that `5g3-ord` records the tuple's final `movementId` branch as unobserved; can any cache serve a balance that never existed at any instant; and does the ledger's one-way-door set still hold once a read model can be rebuilt, since a rebuildable projection is the classic place a supposedly immutable fact gets quietly corrected. |
| 7 | Policy/identity kernel | Critical | **ALSO OWNS, routed 2026-07-29 from Q1-P3b's third review round:** policy narrowing plans are not validated against the selected query's **declared parameter IDs and types** before executor entry, so a plan could reference an undeclared parameter or relabel a declared one's type (admitting e.g. PostgreSQL `infinity`). **Adjudicated not material today and latent by construction:** the only production `CurrentPolicyGateway` implementations are `AllowAllLocalPolicy` (`composed-application-runtime.ts:402`) and `VerificationAllowPolicy` (`release-verification-service.ts:782`), both allow-all, so nothing in production contributes a narrowing plan and `parsePolicyNarrowing` sees only test input. Same shape as the recorded precondition field-locality defect — latent solely because the path that would reach it is closed. **It becomes reachable the moment this row lands**, which is why it lands here: the packet that first produces a real narrowing plan must ship the parameter-binding validation with it, not after. | **DEFERRED PAST G3 BY USER RULING 2026-07-28 — and this is a LAUNCH BLOCKER, not a backlog item.** Both program-review arms hard-gated this before G3; the user has consciously overridden that to compress the inventory timeline. **What the deferral means concretely:** inventory will work, and every principal in a tenant will hold every declared permission. The pilot is demonstrable *only when driven by the team* — **no login may be issued to anyone outside it until this lands**, because there is no such thing as a restricted user. Storage isolation (forced RLS, unprivileged runtime role) still holds between tenants; what is absent is authorization *within* one. **Re-evaluate the moment either of these becomes true:** a person outside the team needs access, or real business data enters the system. **Both program-review arms confirmed this is the whole security posture's missing half, and both hard-gated it before G3.** Storage isolation is strong and verified — forced RLS with tenant/environment predicates, an unprivileged runtime role that rejects smuggled identity, no destructive grants, no SQL-injection surface. Against that: every `CurrentPolicyGateway` in the tree returns ALLOW, and permission IDs compile into reference data that nothing ever evaluates, so within a tenant every principal currently holds every declared permission. RLS is defense in depth; it is not authorization. **Fold in three sub-items the review surfaced:** `module_storage_backfill_checkpoints` carries tenant columns but has no RLS while writable by the module role; migration 0010's principal check was dropped from the receipt INSERT policy and is compensated only in app code; and all policies are PERMISSIVE with no RESTRICTIVE kernel base, which was the team's own stated target. Also owns query-side denial evidence — `semantic-query-gateway.ts` has no `recordNonAccepted`, so a denied read leaves no persisted trace. **Demonstrate a real DENY through the composed app**, not a harness. The one kernel seam with **no owner** — see decisions below. After fan-out, before G3. **Bound by the accepted G2-EK1 expression kernel:** `PolicyDefinition` carries "narrowing conditions" (plan line 643) and §12.2 line 2338 claims policy narrowing for the Formula family, so the kernel's jurisdiction ruling applies here — otherwise a second condition format is born in the trust layer, the most expensive place to unify later. Narrowing may only restrict a live ALLOW and must fail closed; it can never grant, nor override the mandatory kernel predicates (archive exclusion, tenant/environment RLS, record identity, optimistic revision, authorization). **Consumes row 5's policy-predicate seam (competitive review D3):** narrowing lowers into the compiled `WHERE` clause through that seam and is never applied as a post-fetch filter, because post-filtering breaks pagination — the reason prior art rejected the same design. **Also owns the compile-time permission obligation (competitive review D4).** Today a module declares `permissionId`s that compile into reference data nothing evaluates; that state was reachable because our instruments **detect** missing enforcement rather than **prevent** it. Prior art's stronger pattern is to generate a hole that must be filled: an endpoint that ships without an authorization check does not compile. Our equivalent is a compiler rule — a declared permission with no evaluator binding fails the candidate, in the same shape as `validateModuleConformance`. Cheapest at four modules; a migration at forty. Land it with this packet so the rule and its first satisfier arrive together. |
| container-pressure-forges-outcomes | **Docker volume pressure produces a WRONG release-activation outcome, not a timeout** | Critical | **OPEN 2026-08-13, measured by `ux-picker` with a three-run discriminator.** `composed product activates through the kernel` failed with `composed release activation did not verify: NO_SWAP_TERMINAL` **on `ux-picker`'s merge AND on `main` alone at `b289911`** in a worktree carrying none of the packet — so it was pre-existing and not the merge. **Then it passed 16/16 on the same merged tree after reclaiming 27 leaked anonymous volumes and one orphaned `north-star-release-activation` container whose owner pid was dead.** Same code, same test, different Docker state. **This is a worse manifestation than the one `matrix-machine-decay` records.** That row's symptom is slowness and a 30-second container-readiness timeout — loud, and obviously environmental. This one produces a **definite, plausible-looking outcome code**: the kernel reports the release did not swap, which reads as a release-kernel defect rather than as machine state. **A lane hitting it will debug the activation path.** **Owed:** find why activation returns `NO_SWAP_TERMINAL` under container pressure rather than failing loudly, and whether any other gate can be pushed into a wrong-but-plausible verdict the same way. **`main` was red on this at `b289911` and nothing recorded it**, which is how it reached a second lane. Pairs with `leak-guard-orphan` — the orphaned container here had a dead owner, which is that row's exact claim. **THIRD RECURRENCE 2026-08-25, in `PUR-2a` round 6, and this one is the READINESS manifestation rather than the wrong-outcome one.** `release verification leaves an optional self-reference unset and terminates` failed in `test/postgres/module-runtime.test.ts` with `ephemeral PostgreSQL is ready inside its container but its published endpoint is unavailable: ECONNREFUSED 127.0.0.1:57556` — the container reports ready INSIDE itself while its published port refuses. Re-run in isolation under the same lock: **1/1 pass, same code, same tree.** It appeared as the 51st test of a whole-suite run and passed as the first of a scoped one, which is the same position-dependence `postgres-mutation-entries-need-an-isolable-subject` records. **Worth noting for whoever owns this row: the readiness form is the benign one** — it names the transport plainly instead of forging a plausible domain verdict — so the two manifestations differ in cost by a lot, and a fix that only addresses readiness would leave the expensive half open. **RECURRENCE 2026-08-14 in `form-wire-semantics` round 6:** the first browser blast-radius run returned the same `NO_SWAP_TERMINAL` immediately after another lane's PostgreSQL suite released the exclusive lock, while all 28 form-wire tests passed. Post-failure inspection found zero active containers, eight local volumes totalling 904.5 MB, 937 GB disk free and 6.5 GiB memory available; one exclusive retry from that quiet state passed 89/89. This is corroboration of the wrong-outcome class, not proof that volume count alone caused this recurrence. |
| purchasing-requires-inventory | **A release carrying Purchasing must carry Inventory, and nothing says so** | Behavioral | **OPEN 2026-08-22, found by `PUR-1` when `test:postgres` failed an unrelated ABI fixture.** `createManagedTable` calls `requiredLegalEntityMaster` for any `entityOwned` table and refuses with `LEGAL_ENTITY_MASTER_TARGET_INVALID: expected one compiled legal-entity master, received 0` when none is compiled -- and `legal_entity` is declared by the **Inventory** module. `PUR-1` classified both purchasing families `entityOwned` per the charter, so **Purchasing is now coupled to Inventory at the STORAGE layer**, not merely at the file layer where `LEGAL_ENTITY_FAMILY_MAP_V1` happens to live. Two fixtures that build "the composed application without Inventory" -- one in `surface-grammar-conformance.test.ts`, one in `module-storage-transition.test.ts` -- now strip Purchasing to stay valid, and **a third will appear.** Before `PUR-1` the without-Inventory composition had no entity-owned entity at all, so the check was never reached. The refusal is correct and fails closed; what is missing is that the coupling is nowhere declared, so each fixture discovers it as a red. Owed: either state the dependency where a reader will meet it, or move the legal-entity master out of the Inventory module -- the second is the same question the charter fenced when it forbade moving the family map, and it should be answered once rather than per module. |
| enum-option-widening-unplannable | **The v1 storage planner cannot add an option to an enum on an already-released field, and relaxing the fence alone diverges the contract from the database — OBSERVED** | Critical | **OPEN 2026-09-01, found by `PUR-2c` by testing its charter's stop condition before designing anything. Record: [packets/pur-2c.md](packets/pur-2c.md). Scope corrected at review rounds 2 and 3.** `lowerColumn` hashes `shapeFingerprint` over a record including `fieldType` **wholesale**, and an enum's `fieldType` carries its `options`, so any option-list change — a pure widening included — trips `COMPILER_STORAGE_RETYPE_UNSUPPORTED`. Measured on BOTH enums a goods-receipt family needs; the second sits behind an earlier `INVENTORY_CONTRACT_INVALID` from the compiler's conformance pins. **The diagnostic is misnamed — the physical type is `text` either way — but the obstacle is real and the obvious fix is unsafe. NOW OBSERVED END TO END against live PostgreSQL:** with only the retype fence bypassed, the widened release **compiles, prepares and ACTIVATES**, creates **no storage generation**, leaves the enum CHECK **unchanged at five options** (its physical name derives from the field id alone, so the planner's check loop skips it), and the newly compiled option is then **REJECTED by the live constraint** while an old option is accepted. **A proposed limit was tested and does not hold:** an option sorting FIRST — making it candidate verification's `enumOptionIds[0]` witness — **also activated**, and a post-activation census found one table with one five-option CHECK. **Why candidate verification does not catch this is UNDETERMINED and is part of the owed work.** **NOT yet Band A complete:** the probe is uncommitted, depends on a reverted compiler bypass, and of nine required assertions four are met, three partial and two unmet — the decisive gap being the **repair-before-measure** control. **OWED, as three GROUPS:** (1) **compiler and protocol semantics** — a monotonic-superset predicate, an explicit transition element, and PRESERVED refusals for narrowing, option removal, option-ID rebinding, physical-type changes and unrelated retypes (all four already pass against the throwaway predicate); (2) **provider, live-target, catalog, CANDIDATE RELEASE VERIFICATION and activation semantics** — idempotent same-name CHECK replacement, retry/recovery, catalog comparison that understands an intentional definition change, activation that cannot report conformance before the widened definition is physically present, and a determination of whether the verification miss is a gap or a scope limit; (3) **Band A PostgreSQL evidence** to the record's §2.4b assertion table, from a real previous release WITH EXISTING ROWS. **Consumer/adoption boundary:** `INVENTORY_POSTING_ROLES` is separately pinned in domain contracts and compiler conformance, so the packet must either prove a generic mechanism on a fixture and leave the real-consumer census to resumed `PUR-2c` (**the lane's recommendation**) or own those consumers end to end. **Its own charter, not a bridge**, on the `relation-requiredness-relaxation` precedent. **Blocks `PUR-2c` completely.** |
| posting-writer-coverage-is-declared-not-observed | **The writer-inventory gate proves a verifier EXISTS for each relation, never that it RAN** | Critical | **PROMOTED to the live queue 2026-09-01: `5g3-prog` R3, confirmed by the orchestrator — `validateWriterInventory` reads only `verifier.name` and its own comment says the run is unproven; blocks critical-path step 2; owned by `posting-kernel-admission`.** **OPEN 2026-08-26, found by `posting-writer-inventory`'s first review arm (F2).** The construction check compares a derived relation set against a registered relation set. It never resolves, invokes, or observes the verifier. **The original registrations carried arbitrary strings and one of them named `assertDraftTransaction`, a function that does not exist anywhere in the file** — shipped, and accepted by construction, which is what proved the strings decorative. Registrations now pass the verifier FUNCTION and read the id off the function object, so naming an absent verifier is a compile error; **that closes half of it.** What remains open is the Band-A "proxy satisfied while the fact does not hold" vector: a relation whose registered verifier is real but never executes on the path a given posting takes is still accepted. `AGENTS.md` §6 — *a gate must OBSERVE the fact it asserts, never a proxy; inferring from a declaration is a proxy.* **Owed:** per-posting runtime coverage — each read-back records the relations it actually observed, and before commit the posting compares that set against the relations this transaction actually wrote. **The strong form is measurable rather than declared:** every module-schema relation carrying a row with `xmin = txid_current()` was written by this transaction, so scanning them and requiring each to have been observed would close BOTH this row and the edge row above, without any compiler change. **It is a design change beyond that packet's charter and beyond one lane's judgement — cost per posting is the open question — so it is filed for a ruling rather than taken.**  **HALF CLOSED 2026-08-26, and the cost question is now MEASURED rather than open.** What a posting WRITES is now observed rather than declared: `pg_stat_xact_user_tables` gives the module-plane write set, and every relation in it must be in the derived inventory. **Measured: 4.5ms per snapshot on 20 relations one carrying 200k rows, FLAT in table size** because the counters are in memory; the `xmin = txid_current()` scan agreed exactly and cost **11x more at that trivial scale**, growing with the data — which is why the cheap one was taken. **A trap that would have made it wrong: those counters do NOT reset at transaction boundaries**, and this service borrows pooled connections, so the write set is a DELTA against a baseline taken inside the transaction. **An empty observation is a refusal**, because an observer that sees nothing passes everything. **STILL OPEN:** that a registered verifier actually RAN for the relation it is registered against. Observation proves the relation was written and is derived; it does not prove a read-back compared its columns. Owed: per-verifier coverage tokens compared against the observed write set. |
| posting-capability-version-has-three-encodings | **CLOSED 2026-09-04 by `posting-kernel-admission`** (merge `ab2c569`): each verifier now mints a coverage token from the `tableoid` of a row it actually read, and before commit the executed set is compared EXACTLY with the observed write set in both directions, through no code the verifiers share. The survivor this row named — delete a verifier CALL with its registration intact — is the packet's first control and reds naming the relation. **Its declared limit, unchanged:** a token proves a row was READ, not that the verifier's comparisons ran. **The posting capability version is encoded three times and nothing reconciles them** | Critical | **FIX-NOW per `5g3-prog` R1 (2026-09-01, verified by the orchestrator: provider 2, three encodings at 1, `hasValidCapabilityFacts` checks only `>= 1`); owned by `posting-kernel-admission`.** **OPEN 2026-08-31, measured by `PUR-2b` while bumping the constant it was chartered to bump.** `INVENTORY_POSTING_CAPABILITY_VERSION` is now **2** in `packages/postgres-provider/src/inventory-posting-service.ts`. `INVENTORY_CONTRACT_V1.capabilityVersion` in `packages/domain/src/inventory/contracts.ts` is **1**, and `packages/compiler/src/conformance.ts` pins it to that LITERAL through `expectInventoryLiteral(..., ['capabilityVersion'], 1)`. The inventory module definition's `capabilityRequirement.capabilityVersion` on `postingCapabilityId` is **1**, and `buildCapabilityFacts` is what carries it into a release manifest's `capabilityFacts`. **`hasValidCapabilityFacts` in `release-repository.ts` checks only `Number(fact.capabilityVersion) >= 1`, so a release that DECLARES it requires posting v1 while the provider IMPLEMENTS v2 passes every gate in the matrix.** **Measured in the shipped artifact, not inferred:** all ten releases in `apps/web/release/app.compiled.json` that declare the posting capability declare it at `capabilityVersion: 1`, the head release (`releaseRoot` `8476ba3f...`) included — so after `PUR-2b` the release the runtime loads says 1 while the provider implements 2. Nothing compares the declared requirement against the registered implementation at any layer: `validateRegistration` compares the registration to the provider constant, and the executor builds the registration FROM that constant, so the check is self-referential by construction. **The charter said the constant "is not persisted in any migration CHECK", which is true and was verified, but the charter's premise that all `capabilityVersion: 1` literals belong to other capabilities is FALSE** — a grep returns fourteen hits, three of which bind the posting capability. **A second question the round-1 reviewer raised, and it is prior to the first:** the three values may be serving more than one MEANING — an exact negotiated protocol version, a MINIMUM-compatible capability version, or a provider implementation/result-format version. `hasValidCapabilityFacts` treats the fact as a LOWER BOUND (`>= 1`) while `validateRegistration` compares for EXACT equality, so two of the encodings are already read under different rules. A future consumer could compare as exact what validation treats as a bound. Owed: decide what these values MEAN before deciding which is authoritative, then make the other two derive from it or be observed against it. `packages/domain/**` and `packages/compiler/**` were both outside `PUR-2b`'s lease, so this is filed rather than taken. |
| review-record-gate-covered-by-any-later-record | **CLOSED 2026-09-04 by `posting-kernel-admission`** (merge `ab2c569`): `INVENTORY_CONTRACT_V1.capabilityVersion` is the one authority — the module definition reads it, the provider imports it, and the compiler cell no longer spells a second number; a release whose declared capability fact differs from the registered provider version is refused on entry to `#post`, ahead of the stored-receipt lookup, so no path returns without the check. The MEANING question this row raised is answered: exact, because ADR-0063 decision 3 makes it a major version with no minor axis. `hasValidCapabilityFacts` stays a shape check, with the measured reason recorded at the site. **`check-review-record.sh` reports a merge covered when NO record names its packet tip — any later packet's record closes it** | Critical | **OPEN 2026-09-01, measured by the orchestrator while integrating `PUR-2b`, and it is the exact vacuity the script's own comments claim to have removed.** `covered_by_record` covers a merge `M` when `M^2` — the packet tip the review read — is an ancestor of ANY recorded SHA. Every later packet's record sits on `main`, which contains `M`, which contains `M^2`. **So every record retroactively covers every earlier merge, forever.** **Measured, not reasoned:** `a69e1af` (`posting-error-shape`) has second parent `ee8dc0c27edb041969b91294c56c192d9155ef30`, and that SHA appears **nowhere** in `docs/execution/review-log.md` — `grep -F` returns nothing — yet the gate reports all 60 executable commits covered. It is covered by `ec76617` (PUR-2a's record) and now also by `b2575349` (PUR-2b's), neither of which reviewed it. **This is why `lanes.md`'s note that the gate 'already FAILS on `main` for three merges' no longer reproduces:** the claim was true when the `posting-writer-inventory` lane measured it, and it was closed not by anyone reviewing those merges but by the next packet writing its own row. **The script anticipated this shape and missed this path.** Its comments retire two earlier models, the first being *'does ANY record contain this commit'*, which *"main being linear, made one late record cover all history"*. The merge branch reintroduces exactly that through second-parent ancestry, and the self-test does not catch it because its controls assert only that records load and resolve. **THE FIX IS SMALL AND EXACT.** For a merge, the legitimate record is on the packet's own branch line: a SHA that both descends from `M^2` and is an ancestor of `M`. The only commits satisfying both are `M^2` and `M` themselves — so the condition collapses to **the recorded SHA must BE the second parent (or the merge)**, not merely have it as an ancestor. That still admits the `relation-requiredness-relaxation` case this file records, where writing the row produced `55e1f28` which then became the tip and the second parent. **Needs a negative control that would have failed here:** a merge whose tip is recorded nowhere must RED. `scripts/**` and `test/architecture/**`; not held by any live lane. |
| migration-range-encoded-in-a-test-title | **A test's own TITLE encodes the migration range, so every migration goes stale in two files at once** | Behavioral | **OPEN 2026-09-01, filed by the ORCHESTRATOR when DENYING `PUR-2b`'s bridge request.** `test/postgres/trust-substrate.test.ts:63` is titled *"migrations 0006-0022 upgrade accepted G1 and converge with the checked-in snapshot"* while its body asserts `0023`. **Advancing the digit is not a one-file edit**, and that is the whole point: `test/evidence/relation-requiredness-relaxation.expected-red.json` — an ACCEPTED packet's manifest — names that test by title TWICE, in `test.namePattern` and `kills[0].name`, and `measurePhase` asserts the pattern selects at least one test, so renaming the title alone reds `evidence:expected-red` with *the pattern or file selects nothing*. `check:expected-red` stays green either way, because validate mode reads the mutation SUBJECT and that entry's subject is migration `0022`, untouched — **so the two gates disagree, and only the one the lane was not running catches it.** **The bridge was DENIED, not deferred.** Verified by reading before ruling: the title does encode the range, the manifest does name it twice, and `grep -rn '0006-0022'` returns exactly those two sites outside `docs/`. Crossing into an accepted packet's manifest to advance one digit would have un-frozen a matrix-green candidate for a string that executes nothing, and Docker was down so the re-run could not have been paid anyway. **The durable fix is to DELETE the range from the title rather than advance it**, and to repoint both manifest strings at the range-free name — one crossing that ends the recurrence instead of one crossing per migration. **Same class as `press-law-splice-control-pinned-by-line-number`**: a coordinate that goes stale on every unrelated addition, and this is already its second occurrence. **Owner: whoever cuts migration `0024`**, which is the next packet that would otherwise pay the same toll. |

## Standing lessons (why the queue looks like this)

- Every escaped defect so far was **a declared rule with no executing gate**. The fix is
  always the gate, not the instance: executable verification (PR-2), full-matrix acceptance
  (PR-1), executed-file reachability (PR-4b), `EXPLAIN` coverage (PR-6).
- Reviews are excellent at what their charter points them at and **structurally blind to
  everything else**. Four max-effort passes missed all twelve performance findings because
  no charter ever asked about plan quality. Vary the charter, not just the reviewer.
- Latent defects in accepted packets surface when a *later* packet exercises them
  (manifest version, monotonic clock, case-fold uniqueness, resolver authority). This is the
  one-real-module-before-fan-out discipline working as designed.
