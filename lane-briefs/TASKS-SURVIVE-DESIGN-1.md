You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/TASKS-SURVIVE-DESIGN-1 from origin/claude/batch-246b (newest). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: TASKS-SURVIVE-DESIGN-1. TOPIC: a confirmation page and a half-filled Task survive a restart, a deploy and a second server process. THIS PACKET IS A DESIGN WITH PROOF, NOT A BUILD: you change no product code. Deliver docs/execution/packets/TASKS-SURVIVE-DESIGN-1.md (at most 200 lines; the 80-line cap does not apply to a design) and PostgreSQL or integration tests that show today's behaviour.

TODAY (from a review; verify each): every process signs confirmation grants with a key made at its own start (packages/runtime/src/semantic-operation-gateway.ts, SemanticOperationMediationAuthority #confirmationKey, randomBytes(32)); Task steps live in a process-memory Map (apps/web/src/surface-composition.ts, `const sessions = new Map<string, TaskSession>()`). So on another process, and after every restart or deploy, the person sees a refusal or "Task unavailable". docs/operations/staff-signin.md asks for sticky routing, which does not help with a restart.

PART 1, PROVE FIRST (this decides how urgent it is). With real processes or two composed servers on one database, show what happens in each case, with amounts:
 a. Review on process A, confirm on process B; review, restart, confirm.
 b. The confirm is committed but its answer is lost (process killed after commit); the person reloads and presses again; or goes back, reviews again and confirms. Can ANYTHING post twice: Issue, Receive stock, Take from stock, Review payment, depreciation run, customer decision, journal entry? List every door, its single-use or idempotency key, where the key is made, and whether a second press after a restart reuses it.
 c. A Task with several writes killed between two of them: half committed? What does the person see, and can they go on?
 d. Anything else kept in process memory that a person would lose or that decides authority (search the apps and packages for module-level Maps, WeakMaps and randomBytes keys; list each with its effect; guide tours and caches need one line only).
If b or c shows a double post or half-committed books, say so at the top of the record as an URGENT DEFECT with the smallest fix.

PART 2, DESIGN. Compare at most three options for each of the two (signing key; Task steps), then recommend one. For the key consider: a deployment secret shared by the ERP processes with a key id and two live keys for rotation; or no signature at all, a grant stored in the database under RLS, bound to the person, session, company, release fence, operation, record, revision and input digest, with an expiry, consumed once in the same transaction as the write. Say for each: what an attacker gains who can read the database, the environment, or the runtime login; what a lost or rotated key does to open pages; cost per review. For Task steps consider the database under RLS with an expiry and size limit; entered values may be private (pay rates, bank details): say who can read them, how they are erased, and that they never enter a log.
Must hold: no weaker binding than today (same claims, constant-time comparison, single use where it is single use today); nothing is ever confirmed that the person did not see; an expired or foreign grant refuses plainly and offers to review again with what was typed still there; works with one process and with many; no Redis or new service; generic for every operation and Task.
Give the migration sketch (tables, RLS, grants), the changed functions with file and line, the tests and controls, the order of work, and how a running deployment moves over without refusing pages that are open.

===== REVIEW that found it (H1, H2) =====
VERDICT: REVISE 6d25b1964

Independent read-only review of `origin/packet/OWNER-JOURNEYS-4` at `6d25b1964`. The branch moved five times while I read (`ffe603c3c` → `dccc44961` → `ba6f35050` → `6e7616481` → `9de5c4470` → `6d25b1964`). I read the code in full at `ba6f35050` and every later diff: `git diff ffe603c3c..9de5c4470` is the control re-point (`dccc44961`), the fixture close change (`ba6f35050`), the More menu in the script-off page driver (`6e7616481`) the filled record (`9de5c4470`, record only), and `6d25b1964`, which corrects the OWNER-JOURNEYS-3 record and the two from-blank test headers (words only, read in full). Nothing was run. Line numbers are at `ba6f35050`; in `test/helpers/staff-record-pages.ts` add 16 after line 377 for `9de5c4470`.

Short version: the clicked part is real and strict. After the designs are live, every step of both cycles is a real click or typed field in the owner's own Chromium page, found by visible text, with no forced click, no value set by script, no hidden-id selector and no id typed from storage. The amounts are read before each confirm and the end state is compared with literals. The accounting is right. What blocks is wording and two things outside the clicked part: three statements in the record are not true as written (B1, B2, B3), the five controls have no run result in the record (B4), and merging with STAFF-APPROVAL-MERGE-1 needs new shard numbers (H5).

## 1. Every business step, strictly

"Clicked" = the owner's signed-in Chromium page, scripts and styles on, control found by visible text through `test/helpers/owner-clicks.ts` (no `force`, no `dispatchEvent`; `evaluate` is used only to read: a `<details>` open state `:206,:234`, label words `:104`, a search box's kept value `:309`). Typing is Playwright `fill`/`selectOption` (`:285-286`), not key-by-key.

Three limits of "by visible name", none a shortcut:
- Line fields are found by a name only a screen reader announces: the editor gives each line input `aria-label="Line 1 description"` (`apps/web/src/document-editor.ts`, one template: ``aria-label="${h(`Line ${number} ${field.label.toLowerCase()}`)}"``). A sighted person reads the column heading and the row. The test therefore does not prove the visible heading says "Description". Claim 1's "by visible name only" should say "by visible or accessible name".
- The sidebar is located by its accessible name "Release navigation" (`owner-clicks.ts:190-192`), the confirmation page by the attribute `data-confirmation-step="preview"` (`:344`). Both are used to find the region to read, not to choose what to press.
- Home is the origin typed as an address (`:181-183`); every other move is a click.

### Before the clicks (identical in both journeys)

| # | Step | How | Evidence |
|---|---|---|---|
| 0 | Tenant and company exist | Operator fixture, in-process runtime as database superuser (named debt) | `staff-browser-fixture.ts:251-263` |
| 1 | First owner invited; owner enrols and signs in by passkey | Operator invites (named debt); enrol and sign-in happen in Chromium (not re-read here) | `staff-planning-session.ts:55-61` |
| 2 | **First warehouse "North depot"** | **Signed-in form post built by the test**: address built from a surface id, form cut out by regex, CSRF token computed by the test, sent by Node | `staff-preview-client.ts:149-190`, called at `staff-planning-session.ts:62` |
| 3 | Invite the second person | Owner's page, but navigated by a built address (`/staff`), fields by label, button by name; the enrolment link is read from the page and handed by the test to a second browser context | `staff-passkey-review.ts:206-218` |
| 4 | Owner names that person design reviewer | Owner's page, built address `/decisions`; `select[name=kind]` and `textarea[name=targets]` by internal name; **the person's id is read by SQL and then typed** | `staff-passkey-review.ts:219-227, 284-296` |
| 5 | Four designs per cycle (request, arrival, supplier bill, payment / order+invoice, receipt, request, arrival) | **Signed-in Builder posts assembled by the test** (`previewLabel`, `chargeTarget`, `previewStock`, … typed as field names; CSRF computed); saved and submitted through a writer **the fixture runs itself as database superuser** (named debt) | `owner-clicks-purchase.test.ts:65-126`, `owner-clicks-sale.test.ts:72-127`, `staff-fresh-inflow.ts:58-110`, `staff-customer-credit.ts:7-25`, `staff-browser-fixture.ts:450-482` |
| 6 | Second person approves each design | Reviewer's own browser context, built address `/decisions`, buttons by name, passkey; but the design to approve is **picked by index after matching an id read by SQL** (`staff_release_terms`) | `staff-passkey-review.ts:20-66, 318`, `staff-customer-credit.ts:89-109` |
| 7 | Each design goes live | The product's own staff worker process; the test waits on SQL reads | `staff-passkey-review.ts:319-334` |
| 8 | Permissions on the new record types | Nothing written; a SQL read checks the owner seat already holds each | `staff-planning-session.ts:185-195` |

### Purchase, clicked (`test/postgres/owner-clicks-purchase.test.ts`)

| # | Step | How | Lines |
|---|---|---|---|
| 9 | Home, sidebar Companies, open DEFAULT | Clicked (home is the origin typed as an address) | `:133-138` |
| 10 | Set books start 2020-01-01 | Clicked; review page read | `:139-140` |
| 11 | Set up chart (canada, 2, CA) | Clicked; review read | `:141` |
| 12 | Put account: retire 1010 Bank | Clicked; review read | `:142-150` |
| 13 | Set up stock accounting for Receive stock (1200, 2400) | Clicked; review shows code, name and kind | `:151-159` |
| 14 | Product Seal kit (Items > New) | Clicked | `owner-clicks-journey.ts:159-166` |
| 15 | Supplier A | Clicked | `:167-174` |
| 16 | Request 1, one line 5 × 7 = 35, Save draft, Open, Confirm | Clicked; saved line row read; Open preview title only | `:194-227` |
| 17 | First delivery, one line 5 at CAD 4, Save draft, Mark ready, Confirm | Clicked; preview title only | `:229-250` |
| 18 | Receive stock, read, Confirm | Clicked; title, summary, headings and whole row (5, EA, CAD 4, CAD 20.00) read first; SQL: no movement before, ledger after | test `:174-208` |
| 19 | Supplier bill First batch, one line 5 × 4 = 20, Save draft | Clicked | `:213-229` |
| 20 | Issue, read, Confirm → SB-000001 | Clicked; headings, summary and both rows with account code and name | `:230-245` |
| 21 | Outgoing funds CAD 20, Save, open by name | Clicked | `:249-258` |
| 22 | Issue, read, Confirm → OUT-000001 | Clicked; headings and both rows | `:259-274` |
| 23 | Show open balances, choose the bill, 20, Review payment, Confirm | Clicked; whole confirmation pinned | `:275-287` |
| 24 | Final balances | SQL reads against literals | `:291-315` |

### Sale, clicked (`test/postgres/owner-clicks-sale.test.ts`)

| # | Step | How | Lines |
|---|---|---|---|
| 9-11 | Home, company page, books start, chart | Clicked | `:134-143` |
| 12 | Stock accounting for Receive stock | Clicked; review read | `:144-152` |
| 13 | Stock accounting for Take from stock, cost of sales 5000 | Clicked; review read | `:153-163` |
| 14-16 | Product, Supplier A, Customer A | Clicked | `:167-170` |
| 17-18 | Purchase 1 (10 × 3), Open; Delivery 1 (10 at 2.50), Mark ready | Clicked | `:171-179` |
| 19 | Receive stock, read, Confirm | Clicked; headings and whole row (10, CAD 2.5, CAD 25.00). **Title and summary not read here** | `:180-202` |
| 20 | Order 1, one line 6, charge 33.06, Save draft, Open, Confirm | Clicked; saved line row read | `:206-228` |
| 21 | Take entries from stock, Review, Confirm, Back to order | Clicked; one sentence of the review read | `:229-237` |
| 22 | Open entries slip | Clicked | `:238-240` |
| 23 | Take from stock, read, Confirm | Clicked; summary, headings, whole row (6, CAD -15.00); SQL movements before and after | `:246-279` |
| 24 | Open Dispatch orders, Bill lines, Review, Confirm | Clicked; one sentence read, **no amount on this review** | `:283-291` |
| 25 | Customer bill list, row "Customer A / Draft", Edit, date, Save draft | Clicked; 33.06 CAD read on the draft | `:292-299` |
| 26 | Issue, read, Confirm → CB-000001 | Clicked; headings and both rows | `:300-315` |
| 27 | Customer receipt 33.06, Save, open by name, Issue, read, Confirm → RC-000001 | Clicked; headings and both rows | `:318-343` |
| 28 | Show open balances, choose CB-000001, 33.06, Review payment, Confirm | Clicked; whole confirmation pinned | `:344-355` |
| 29 | Final balances | SQL reads against literals | `:359-388` |

Ids: record ids come from the address bar (`owner-clicks.ts:174-178`) or a SQL read by name (`owner-clicks-journey.ts:13-27`) and are used only in SQL comparisons. None is typed into a page in the clicked part.

## 2. Assertions and accounting

Real. Each money or stock confirmation is read from the visible page first and the expected values are literals in the test. The final state (`stockMovements`, `netByRole`, `clickedDocument`) is read by SQL and compared with literals, not with numbers taken from the app.

Accounting is right for a small business, signs and sides included (positive = debit):
- Purchase: receipt Dr 1200 Inventory 20 / Cr 2400 received-not-billed 20; bill Dr 2400 20 / Cr 2000 Payable 20; payment Dr 2000 20 / Cr 1000 Cash 20. End: inventory +2000, cash −2000, payable 0, received-not-billed 0, both documents settled.
- Sale: receipt Dr Inventory 25 / Cr received-not-billed 25; shipment Dr 5000 Cost of sales 15 / Cr Inventory 15 (6 at the received 2.50); invoice Dr 1100 Receivable 33.06 / Cr 4000 Revenue 33.06; receipt Dr 1050 Undeposited funds 33.06 / Cr Receivable 33.06. End: revenue −3306, cost of sales +1500, inventory +1000, receivable 0.

Limits to say out loud (none is a posting error):
- No sales tax in either cycle. A Canadian company charges and claims GST; neither journey has a tax line.
- The owner must retire "1010 Bank" before paying (`purchase :142-150`); the payment then comes out of "1000 Cash on hand". A real business pays from the bank. The journey enters no account on the payment; I did not read whether the screen could offer one.
- The customer's money ends in Undeposited funds; no deposit to a bank is made. In the sale the supplier is never billed, so CAD 25 stays in received-not-billed (asserted, `sale :370`).
- Line amounts (35, 20, 33.06) are typed by the test; whether the product multiplies quantity by price is not exercised.
- The stock previews show no account. Claim 2's "each … account … is read from the page before it is confirmed" holds for the issue previews and the company tasks; for Receive stock and Take from stock only a sentence naming roles is read, and for the sale's Receive stock not even that (M2).

## 3. "Nothing is sent beside the browser"

- The check is `/HeadlessChrome|Chrome\//` on the `User-Agent` the request declares (`owner-clicks-journey.ts:91-102`). **A non-browser request passes it** by sending that header: `transport` spreads the caller's headers last (`staff-preview-client.ts:61-68`), so `visit(path, form, { 'user-agent': 'Chrome/1' })` is invisible; so is Playwright's own `page.request`/`context.request`, which sends the browser's user agent. The control proves only the case of a request with no user agent.
- It applies from `sticky = true` (`purchase :130`, `sale :131`), that is after the location, the invitations, the designs and the approvals. Everything in rows 2-8 is before it.
- It sees only the ERP listener. SQL through `f.pool`, the identity service and the worker process are outside it. After the switch the test sends only SQL reads (by reading).
- Error filters: the console and page-error listeners are unfiltered (`owner-clicks.ts:40-45`). Both status checks exempt documents (`:59-62`, `:139`), so a page answered 4xx/5xx (a 422 refusal page, the 409 Task recovery page) is not a problem by itself; the next assertion on that page would fail. Only the owner's page is watched, only after the designs.

Smallest fix (M1): record `method + path` of every `page.on('request')` and compare that list with the listener's list one for one. Then the header no longer matters.

## 4. Scoreboard, and sticky routing

The asserted scoreboard is three names. Missing from it or too mild:

- **Designs posted, not clicked**: prose only ("Remaining debts"), by reference to an older review's table rows. Not a named debt, so nothing fails if it grows.
- **The second person**: prose only. Two points the record does not say: the owner cannot approve their own design (the product refuses, `staff-passkey-review.ts:308-315`), so "alone" is not reachable by any amount of clicking; and the reviewer's id is read by SQL and typed, and the design to approve is chosen by an id read by SQL.
- **`fixtureHostsStaffDraftWriter` is worded too mildly** (B3). The record: "the fixture hosts staff drafting until STAFF-APPROVAL-MERGE-1 lands". The code: "production's ERP process hosts no draft writer" (`staff-browser-fixture.ts:474`), and the writer the fixture supplies is opened with `databaseUrl: db('postgres')`, the superuser (`:450-468`). In plain words: on the product as deployed today an owner cannot save or submit a design at all; the test supplies that service itself, as database superuser.
- **The first location**: on no list, and the record says the opposite (B1).
- **Sticky routing**: prose and a sentence in an operations document; not on the scoreboard.

**Sticky routing is a product defect, not a test detail.**
- Confirmations: each process signs its confirmation pages with a key it makes at start, `#confirmationKey = randomBytes(32)` (`packages/runtime/src/semantic-operation-gateway.ts:846`, verified `:1021-1037`). A Confirm that reaches another process fails the signature.
- Tasks: the steps of a Task live in a `Map` in process memory, one hour, at most 500 (`apps/web/src/surface-composition.ts:2898, 3200-3233`).
- What the person sees: on Confirm, a refusal page (`OPERATION_CONFIRMATION_REQUIRED`, 422, `surface-runtime.ts:4157-4168`); on a Task step, "Task unavailable. This task is expired, unavailable, or no longer applies to this record. Reopen the record and check its current state before starting again." (`message-catalog.ts:155-162`). Behind a plain round-robin balancer with two processes about every second confirm fails.
- **Sticky routing does not cover a restart, a deploy or a crash**: the key and the Task map are gone, so every confirmation page and every Task open at that moment fails once, also with one process.
- Double posting: not established either way. What I read: the refused confirm invokes nothing; the confirm form carries its own request key (`preserved`, `surface-runtime.ts:7130-7140`), so pressing the same Confirm twice replays. One case I could not settle by reading: a multi-step Task whose process dies after some steps committed. Its request keys were only in the lost session; a fresh Task gets fresh keys, so protection then rests on each step's own rule (for "Bill lines", the second run is refused). Not verified for other Tasks. Second open case: a Confirm commits, the answer is lost in a restart, and the page still offers Issue (filed). The issue path compares the stored revision with the reviewed one (`open-item-capability-executor.ts:2021`) and moves from a named state (`:1132`), which should refuse a second issue; I did not trace it to the end, and no test in this packet presses Issue on an issued document.
- Is our deployment sticky today? **There is no deployment configuration in the repository** (no compose, balancer or replica file; `docs/operations/` holds six documents). Stickiness exists only as the sentence this packet adds to `docs/operations/staff-signin.md:28-32`. I found no start-up check for a second process (grep for replica, sticky, affinity in `apps/api/src`; not an exhaustive read). The same document already tells operators to share the rate key between replicas (`:27`), so more than one replica is an intended set-up.
- The test's "two replicas" are two application objects in one Node process (`staff-browser-fixture.ts:687-706`), sharing module state (the Task map among it). Once `sticky` is on, the owner's session is pinned (`:712-724`) and **the second one serves no request of the clicked part**. The click-through therefore shows one process, not two.

Smallest fixes: now, add a named debt (for example `oneErpProcessHoldsConfirmations`) to all four journeys and say "restart" in the document; product, one small packet: derive the confirmation key from a shared secret file as the rate key already is, and keep Task sessions in the database or make "Task unavailable" restart the Task with its inputs.

## 5. The two product fixes

**409 → 200 on the "repeat as the page" answer** (`apps/web/src/app-server.ts:894-897, 936-940`). Safe for the product's own script, with two notes.
- The script decides by header before it looks at the status: the editor throws its fallback when `x-rain-fragment-fallback` is `page` or the fragment header is missing (`surface-client.ts:337`); the Task script reads the two headers and never the status (`:126-129`). The third sender, the planner map, does read the status: `if(!response.ok || …) throw` (`surface-client.ts:1268-1269`). An exception in a map request falls into `catch { … else fallback() }` (`app-server.ts:949-952`), which answered 409 and now answers 200 with an empty body and the fragment header. The script then parses an empty document and finds no map region; by reading, the next lines throw into the same `catch` as before (`:1270-1274`), so the person sees the same fallback. Not run; this is the one place a failed fragment now passes a status check, and it is saved only by the empty body. No sender exists outside `surface-client.ts` (grep over `apps/` and `packages/`).
- Tests (grep for the header over `test/` and `apps/web/test`): no other test asserts 409 on a fragment; `composed-application.spec.ts:2548-2552` replays a Task fragment and already expects 200. One existing assertion was edited from 409 to 200 with an added empty-body check (`test/integration/surface-data-binding.test.ts:8214-8217`). That is a changed expectation, stated, not a weakened check. `staff-field-preview.test.ts:194, :345` send the header to the Builder and expect 400/403/404(/409); the first of those loops allows no 409 and passed before this change, so that request was never answered by the fallback (the staff form path checks the fragment header itself, `app-server.ts:507-512`); I infer both are unaffected. Not run.
- Cache: these are POST answers; not cacheable. Security: the cross-site 403 is unchanged (`:908-911`).
- Could a failed save look like a success? Not to the product's script. To anything that reads only the status, yes: an edit that was not applied, and an exception inside fragment handling (`:949-952`), now both answer 200 with an empty body. Before, they were 409, so a status-based monitor could count them; now it cannot (L1). No such monitor is in the repository.

**The icon line** (`<link rel="icon" href="data:,">` on eight standalone pages, `surface-runtime.ts:3279, 7110, 7140, 7164, 7174, 7406, 7415, 9572`). Correct and harmless: the page's policy allows `data:` images (`app-server.ts:379`), the shell already had it (`:7488`), and the three golden renders differ by exactly that tag. One page builder still has a head without it (`customize-screen.ts`, by grep); not on the clicked path, not checked further.

## 6. OWNER-JOURNEYS-3 findings, controls, older tests, ci.yml

| OJ-3 finding | Now |
|---|---|
| B1 `assertDebts` drops an unlisted name | Closed: refused (`from-blank-debts.ts:98-106`) with a unit test, registered in the three lists |
| B2 Issue not pressed; product and others assembled | Issue closed (`from-blank-journey.ts:117-125`, `staff-applied-receipt.ts:156-175`); product closed (`pages.createItem`). Location, payment entry, open balances and company tasks are still assembled in the from-blank journeys and the record now says so. The two from-blank headers and the OJ-3 record were corrected in `6d25b1964`; the correction carries B1's false location clause |
| Rows 6, 7 (labels, disabled buttons) | Closed (`staff-record-pages.ts:113-118`; label then operation) |
| M1 headings, M2 whole rows, M3 Task reviews, L2 retry | Closed |
| L1 any `OPERATION_UNAVAILABLE` accepted | Open (`staff-issued-invoice.ts:364-366`), not claimed |
| L3 replay of one Task confirm, L4 Open/Mark ready read | Open; the click-through reads the title only |
| Stock preview shows ids | Filed; see B2 |
| OJ-2 M3, M4 (worker wait, close order) | Done. Note: the worker wait fell from 300 s to 90 s for every user of that helper (`staff-worker-process.ts:79`); stricter, and a flake risk on a slow runner |

Controls (`test/evidence/OWNER-JOURNEYS-4.expected-red.json`), by reading; none run by me:
- `purchase-click-wrong-amount`: anchor matches once; page shows CAD 25.00, test expects 20.00. Genuine.
- `sale-click-missing-posting`: genuine; fails on the movements read.
- `purchase-click-disabled-button`: anchor matches once (`component-registry.ts:3296`, the command form; Task start buttons are rendered elsewhere, so the company-page tasks are not disabled by it); expects `"Open" is disabled`. Genuine by reading; the record has no run figures (B4).
- `purchase-click-swapped-headings`: anchor matches once (`open-item-capability-executor.ts:1518-1519`). Genuine.
- `purchase-click-request-beside-browser`: genuine for a request with no user agent only (section 3).
- Re-pointed `purchase-hidden-owner-command`: text now matches `staff-stored-receipt.ts:260`.

No older test is weakened that I found; two things changed for the from-blank journeys only:
- Their Issue steps no longer go through `checkStaffPostingReview`, which also asserted the shape of the Issue request (record id, expected revision, operation id, a CSRF token and request key present, no confirmation grant on the first post; `f718c1e0d:test/helpers/staff-payment-form.ts:140-180`). The page driver checks the label and the operation instead. Every other caller of that helper keeps those checks. I read the removed side of the `staff-record-pages.ts` diff in full and the added side only in part.
- `assertShownRows` accepts a name or an id where the old code required the id.
The record itself lists the PostgreSQL files that use the edited shared helpers as not run (`staff-receipt-payable`, `staff-stock-cycle`, …), with the fixture's new close order and the 90 s worker wait.

**The fixture close (`ba6f35050`), asked specifically.** A failing close cannot hide a failed journey: `run` is awaited inside `try`; the `finally` now collects close errors instead of throwing (`staff-browser-fixture.ts:756-757`); the collected error is thrown only after the block (`:760`), which is reached only when the journey did not throw. A journey that passes with a failing close fails the test with the close error, so that is not hidden either. Two uncaught lines remain inside the `finally`, both older than this packet: `await rm(dir, …)` (`:758`) and a close that throws before returning a promise; either would replace the journey's error with its own. Smallest fix: wrap `rm` the same way.

**The More menu (`6e7616481`), asked specifically.** It is what a person does, not a way round a hidden button: when the one button with that label is not visible, the driver clicks the `<summary>` of the `<details>` that contains it and nothing else; the press that follows still refuses a hidden or disabled button (`staff-record-pages.ts:113-118`). A button hidden by any other means stays hidden and fails. Two limits: the summary's own text is not read (it is not checked to say "More"), and this driver runs with styles off, so a button hidden by a style sheet looks visible to it; the click-through, with styles on, has the same step (`owner-clicks.ts:226-240`) and does catch that.

`.github/workflows/ci.yml`: `git diff 816ec676e..6e7616481 -- .github` is 8 added lines: `153,` and `154,` in the shard list and the two run steps. Nothing else.

## 7. Merge hazards

Tips read: UI-GAPS-1 `3ec8de4c9`, STAFF-APPROVAL-MERGE-1 `561aaca46` (`6f31aed46` plus three record files), POSTED-FREEZE-1 `547bde88b`.

- **All three**: text conflicts in `package.json` (the long `test`, `test:unit:core` lines) and `test/helpers/reachability-producers.ts` (same append point). Follow producer order when resolving.
- **STAFF-APPROVAL-MERGE-1** (H5): it takes shards **153, 154 and 155**. This packet's 153 and 154 collide: conflicts in `ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test-lock-observability.test.ts`, and the two test files' first lines must be renumbered (156, 157). The record calls its numbers provisional; it does not name the other packet.
- **STAFF-APPROVAL-MERGE-1**, meaning: there the ERP drafts through a production service on its own runtime login, but the fixture still records `fixtureHostsStaffDraftWriter` around it (`staff-browser-fixture.ts:504, 648` on that branch). After the merge the debt is recorded although the reason is gone; retiring it is then one line in `from-blank-debts.ts` and in all four `assertDebts` lists. It also changes the review request flow (migrations 0203, 0204) under `inviteNamedReviewer`; re-run both click journeys on the merged tree.
- **UI-GAPS-1** (B2): its stock previews show "Seal kit (PART-AX19)" and "North depot (NORTH)" (`record-labels.ts` "Title (CODE)"; its own `staff-supply-for-sale.ts:161-162`). This packet's helper accepts the id or the bare name "Seal kit" / "North depot" (`staff-record-pages.ts:627-648`). All four journeys' stock previews fail after that merge. `staff-supply-for-sale.ts` is edited on both sides (UI-GAPS-1 edits the older, non-page assertion); it merges without a text conflict, so nothing flags it.
- **UI-GAPS-1**: it hides Issue on an issued document; no effect (the journeys press Issue on drafts only). Pinned product wording that a wording fix elsewhere would break: "Back to order" on the company page (`owner-clicks-journey.ts:128`), "an Customer bill" (`sale :288`).
- **POSTED-FREEZE-1**: different base (`a4c0c7efd`). It refuses writes to issued values through the interpreter. By reading, the journeys edit only drafts (the invoice date before Issue), and balances move through the open-item executor it leaves alone. Re-run the sale on the merged tree; not proved here.

## Findings

### Blocking

**B1. The record says the click-through clicks the first location. It does not.** "Remaining debts": "In the from-blank journeys (not the click-through) these stay signed-in form posts the test assembles: the first location, … ; the click-through does each by clicks." In both click journeys "North depot" is made by `createLocation` (table row 2). Both test headers also say "the owner clicks every step by its visible name". Scenario: the owner is told the warehouse was clicked; nobody has ever clicked the Location form. Smallest fix: strike "the first location" from that sentence and add "one location, by an assembled form post" to claim 1's "after the designs are live" clause and to both headers. Better: click it (it must exist before the Builder opens, so before the designs). `6d25b1964` repeats the false statement in two new places: the from-blank headers now say of the first location, payment entry, open balances and the company tasks "(owner-clicks-purchase clicks them all)" and "(owner-clicks-sale clicks them all)" (`test/postgres/from-blank-purchase.test.ts`, `from-blank-sale.test.ts`, header comments). True for three of the four; false for the location. Fix those two lines with the record.

**B2. "Ready for UI-GAPS-1" and "the helper accepts either" are false.** See section 7. Scenario: UI-GAPS-1 merges, all four journeys go red on the first stock preview, and the record said this was handled. Smallest fix: let `ShownRecord` carry the code and accept `name (code)`; or strike both sentences and name the hazard.

**B3. `fixtureHostsStaffDraftWriter` is worded as a hosting detail; it means the deployed product cannot save a design.** See section 4. Smallest fix: one sentence in the record and in the comment at `from-blank-debts.ts:16`: "on the deployed ERP an owner cannot yet save or submit a design; the test runs that service itself as database superuser".

**B4. The five controls have no result in the record.** `9de5c4470` fills the gates and times (both click journeys 1/1, 413 s and 424 s) but leaves "Expected-red: ER-PLACEHOLDER", and its own subject line says "expected-red results pending". A control that was never seen red proves nothing; the claims "a wrong amount is caught", "a disabled button is never pressed" and "a request beside the browser is caught" rest on them. Smallest fix: run the five and write the results at the final SHA. Also in that record: `test-lock-observability` 18/20 (the two reds are explained by the sandbox running as root; CI must show 20/20), and the other users of the edited shared helpers were not run.

**Not blocking this packet, by my reading of "a production defect blocks":** H1 (sticky routing) is a real product defect, but it is older than this packet, which found and disclosed it; it blocks the program sentence and the first customer, not this merge. If the rule is read strictly, move H1 to this list; the fix list for the lane is the same either way (name the debt, say "restart").

### High

**H1. Sticky routing is a product defect recorded as a deployment note**, incomplete (restart) and off the scoreboard. Section 4.
**H2. The click-through's "two replicas" is one process serving every clicked request.** Claim 4 and both test headers ("behind a sticky balancer over two instances") suggest more. Fix: say "pinned to one of two in-process instances; the other serves nothing".
**H3. Designs and second person are not named debts.** Fix: two names on the list (`designsPostedNotClicked`, `reviewerChosenByStoredId`) so the scoreboard, not prose, carries them.
**H4. "Alone" is not reachable**: the product requires a second person for every design. Owner ruling needed on the program sentence.
**H5. Shard numbers 153/154 are taken by STAFF-APPROVAL-MERGE-1.** Renumber at integration.

### Medium

**M1.** The user-agent check can be passed by any request that declares Chrome. Fix in section 3.
**M2.** Sale, Receive stock: title and summary not read (`sale :180-200`); add the two lines the purchase has (`purchase :176-180`). Reword claim 2: stock previews show no account.
**M3.** Measured 413 s and 424 s side by side in the lane; estimates 560 s and 580 s; OJ-3 reported a 470 s per-test limit it could not locate, and neither could I. The margin under that limit is under a minute on the lane's machine; the record's "twice-slower runner, about 14 minutes" would be over it. Find where the limit is applied before queueing.
**M4.** Document answers with an error status are exempt from the two status checks (`owner-clicks.ts:59-62, 139`). Fix: fail on any document ≥ 500, and on 4xx unless the step declares it.

### Low

**L1.** 409 → 200 removes the status signal for a not-applied edit and for an exception in fragment handling. Log a counter or keep a distinct header for the exception case.
**L2.** Closed by `6d25b1964` (from-blank headers and the OJ-3 record now say which steps are assembled posts), except the location clause, which is B1.
**L3.** Worker wait 300 s → 90 s.
**L4.** `customize-screen.ts` head has no icon line.
**L5.** Product limits seen: Bank must be retired to pay; no tax; "Back to order" on the company page; drafted bill has no name (the last two are filed).

## The strongest honest sentences

**Purchase:** "An automated test, acting as the owner in a real browser, completed a purchase by clicking only: books start, chart, stock accounts, a product, a supplier, a request, an arrival, receiving 5 units, the supplier's bill, the payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 20 of stock paid from cash and nothing owed. Before the clicking started, the test itself had posted the forms that build the four record types (a second person approved each) and the form that creates the one warehouse. It ran on one server process, with no sales tax."

**Sale:** "An automated test, acting as the owner in a real browser, completed a sale by clicking only: set-up, a product, a supplier, a customer, receiving 10 units, an order for 6, taking them from stock at their CAD 15 cost, the invoice for CAD 33.06, the customer's payment and applying it. It read each amount on the page before confirming, and the books ended with CAD 33.06 revenue, CAD 15 cost of sales, CAD 10 of stock and nothing owed by the customer. Before the clicking started, the test itself had posted the forms that build the four record types (a second person approved each) and the form that creates the one warehouse. It ran on one server process, with no sales tax."

Neither sentence may yet say "from a blank company", "built", "alone" or "on the product as deployed".

## What remains before "an owner built and ran this alone, by clicking, from a blank company" is true for both

1. The deployed ERP can save and submit a design itself (STAFF-APPROVAL-MERGE-1), and `fixtureHostsStaffDraftWriter` is retired.
2. The four designs of each cycle are built by clicking the Builder page.
3. The first location is clicked.
4. Naming the reviewer and each approval are done by visible names, with no id read from storage.
5. "Alone" needs an owner ruling: the product requires a second person for every design, and the hosting company installs the company and invites the owner. Either the sentence says "with one other person approving", or the product lets a sole owner approve.
6. Not part of the sentence, but before a customer: confirmations and Tasks survive a second process and a restart.

## What I did not check

- Nothing was run: no test, no control, no CI. Every "genuine" above is by reading.
- The added side of the `staff-record-pages.ts` diff beyond `press`, the preview helpers and the More menu.
- Whether the map script's path after an empty 200 really ends in its old fallback (read, not run).
- Whether the payment screen can offer a choice of account.
- `ownerPageFor`, enrolment and passkey sign-in: not re-read.
- Whether Chrome writes a console error for a page answered 4xx/5xx.
- What a second Issue on an issued document does (filed as still offered).
- Where the 470 s limit is enforced; the shard budget check.
- The partially committed Task after a process loss, beyond "Bill lines".
- POSTED-FREEZE-1 and STAFF-APPROVAL-MERGE-1 beyond the files named; no merged tree was built.
- `actual-receipt-books.ts`, `staff-books-form.ts`, `staff-payment-form.ts`: not re-read (not on the clicked path).
- The Customize screen's favicon; any deployment outside this repository.

## Owner rulings

1. May the program say "2 of 2 cycles clicked by an owner in a browser, after the designs"? Recommendation: yes, with the two sentences above, once B1-B4 are fixed.
2. Sticky routing: accept as a named debt now and charter the shared key and stored Task sessions before the first customer? Recommendation: yes.
3. "Alone": change the program sentence to "with one other person approving each design", or allow sole-owner approval? Recommendation: change the sentence; keep the second person.
