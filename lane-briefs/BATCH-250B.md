You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-250B from origin/packet/BATCH-249 (its newest head). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-250B. TOPIC: the owner-by-clicking journeys (OWNER-JOURNEYS-3, -4, -5) join batch 249, with the review's fixes. This is the program's goal: an owner alone builds and runs a purchase and a sale from a blank company. High priority.
1. Merge origin/packet/OWNER-JOURNEYS-5 (9b4b1e110; contains 3 and 4) in one merge commit, by meaning, following the review's "joins by hand". Keep both out-of-process helpers in staff-browser-fixture.ts, and the base's wait for whichever worker took a review request. Free shard numbers also on the first line of each click test file.
2. Fix R2 to R10 of the review below, each with a test, and a control where it is a claim. Rulings:
   - R1: the two cycles are counted WITH the clause: "the hosting company installed the company, invited the owner and switched on drafting of storage changes (STAFF_ERP_DRAFTING=on; the operations page recommends no-storage until STORAGE-RETIRE-2 lands)". Write it in both claims. Do not change the default or the operations page.
   - Books and stock: look for pages on which the owner reads the ledger and the stock on hand. Where they exist, the journey ends by opening them by clicking and reads the amounts there as well as in the database. Where one does not exist, the claim says "checked in the database", and the record names the missing generic block.
   - R2: say what is left over (goods received and not billed, with the amount).
   - R3: read the own-approval sentences on the page, and the read-only row check of who approved, in the purchase and the sale.
   - R4 and F4 together: first find the cause of "Page not found" with a test that opens Customize in a loop across a go-live. Fix it at the cause: a page must serve the old or the new release during the switch, never 404. Then the self-changing list retries after a failed answer, a bounded number of times, and then says that it stopped and to reload. Then the journey waits on Customize again, as an owner does.
   - R5: put the step wait back to 20 s, or show by measured times which single step needs more and give only that one a named, longer wait, with the reason in the record.
   - R6: the items owed from OWNER-JOURNEYS-4, including P1: the bare catch in apps/web/src/app-server.ts answers 500 with the fallback header in that catch only, and the journeys fail on it.
   - R7: a title names every record type that the change creates (or the first and "and N more"). R8: keep keyboard focus, and announce once. R9: bound the cost; no share lock held across 64 reads. R10: make the control prove something, or retire it with the reason.
3. LESSONS from batch 248's CI, do them before you say BUILT:
   - `git diff --check origin/main HEAD` is clean. Schema snapshot only from a cluster with the locale en_US.UTF-8, proven by check:schema PASS on the unchanged base first.
   - For each changed sentence, code or title, git grep the old one in test/postgres, test/helpers, test/integration and apps/web/test, and run every file that meets it.
   - Run on the merged tree: the five owner-clicks journeys, from-blank-sale, from-blank-purchase, staff-sole-owner-approval, staff-approver-raise, the change-title and surface-runtime tests. Two at a time at most; each journey green three times in a row, with the times in the record: GitHub's runners are sometimes half as fast.
   - Shards by scripts/pack-postgres-shards.mjs, a long journey on a shard of its own within the budget, then node scripts/regen-shared.mjs; the union proof.
4. Gates: typecheck, lint, format check, all of test/architecture, the whole unit suite, test:compiler, test:integration, expected-red validate, regen-shared --check, pack-postgres-shards --check.
Merge origin/packet/BATCH-249 again before the final push: its lanes may still add fixes. Another lane (BATCH-250A, permissions) works beside you on the same base; keep shared edits small.
Record docs/execution/packets/BATCH-250B.md: at most 80 lines, Status on line 3, "CI tier: pending full" on line 4, the two claims word for word; BUILT only when the numbers are in the record. Push after every step.

===== REVIEW OF OWNER-JOURNEYS-5 (REVISE 9b4b1e110) =====
REVISE 9b4b1e110
PURCHASE: COUNT because every step after the hosting company's is a click or typing in the owner's own browser against the three staff processes started from `staff-main.ts`, and I found nothing that does a step for the owner; the count holds only with three conditions: the sentence names the non-default `STAFF_ERP_DRAFTING=on` as a third hosting step, the journey is green in the batch's CI (all evidence so far is the lane's machine), and it is said that the final books and stock are checked in the database, not on a screen.
SALE: COUNT on the same grounds and the same three conditions, after its sentence stops saying "nothing owed" (CAD 25 received from the supplier is never billed; the test asserts it).

Independent read-only review of `origin/packet/OWNER-JOURNEYS-5` at `9b4b1e110` (code head `c6ef6d500`; the tip changes only the record). Nothing was run. Every "genuine", "clean" and "closed" is by reading; every run figure is the lane's. What I only inferred is listed at the end. The orchestrator's earlier note in this file is kept as `OWNER-JOURNEYS-5.rulings-80f31ec9c.md`.

Why REVISE although both cycles may be counted: the journeys are sound, but the packet as written has two claim sentences that are not true as worded (R1, R2), one check that was removed and not replaced (R3), a waiting list that can stop for good at exactly the moment it matters (R4), a lengthened wait the record does not mention (R5), and the binding addendum items 9-11 of its own fix brief are not done (R6). One short round; no journey needs rewriting.

## Findings, worst first

**R1 (claim). "Under the documented STAFF_ERP_DRAFTING=on" hides that the operations page tells the operator not to use it.** `docs/operations/staff-signin.md:40`: "Keep `no-storage` until packet STORAGE-RETIRE-2 is installed." The default is `no-storage` here and on BATCH-248, 249, 249A-C (`apps/api/src/staff-main.ts`, `STAFF_ERP_DRAFTING ?? 'no-storage'`), and STORAGE-RETIRE-2 is in none of them. Scenario: an owner at a hosting company that followed the page opens Customize, designs "Source requests" and reads "this company does not send those for review from this screen yet"; neither cycle can be built. Fix: both claims and both test headers list three hosting steps (install, invite, switch `STAFF_ERP_DRAFTING` to `on` against the page's current advice), and the program sentence carries "on a deployment switched to send storage changes for review". Owner ruling: count with that clause (my recommendation), or wait for STORAGE-RETIRE-2.

**R2 (claim). The sale sentence says "nothing owed".** The sale ends with `accrued_liability: '-2500'` (`owner-clicks-sale.test.ts`, final `netByRole`): CAD 25 of goods received and never billed. OWNER-JOURNEYS-4 said "nothing owed by the customer"; this record dropped the last three words. Fix: restore them and add "CAD 25 received and not yet billed by the supplier" (this is W4 of the last review, now worse).

**R3 (test). Nothing checks any more that the four approvals are the owner's own.** OWNER-JOURNEYS-4 ended with `assertReviewerApprovals(f, actor.principalId, 4)`; it is gone from the purchase and the sale. What remains is on screen: `approveOnDecisions` waits for the own-approval note to exist (`[data-own-approval]`), presses "Approve my own change" and waits for "Confirmed. Decision reference" (`owner-clicks-designs.ts:281-307`); it reads no sentence of the note and nothing of the terms beyond the heading "Proposed changes"; `waitUntilLive` accepts any line starting "Live:" (`:334`). Scenario: a change makes the worker mark a design live on some other approval; both journeys stay green. Smallest fix: read the note's sentence and the "Live: approved by you, its author, ..." sentence as shown, and add the read-only row check the second-approver journey already has (`owner-clicks-second-approver.test.ts:167-177`), expecting four rows, the owner's name, own approval set.

**R4 (product). The self-changing list stops for good on one failed answer, and F4 produces that answer at go-live.** `apps/web/src/surface-client.ts:52-76`: any answer that is not 2xx ends the fetching, with no word on the page; the line goes on saying "This list changes by itself." The list fetches exactly while a request is APPROVED and waiting for the worker to make it live, which is when F4 answered "Page not found" (404). Scenario: the owner approves, returns to Customize and watches "Waiting for: the staff worker to make it live"; one fetch falls into the switch, gets 404, and the line never turns to "Live" until the owner reloads. No journey covers it: `waitUntilLive` now waits on home through the switch (`owner-clicks-designs.ts:317-327`), so the product's own waiting page is not exercised during the one moment it exists for. See section 4 for the fix.

**R5 (limit). Every step's wait went from 20 s to 60 s and the record does not say so.** `test/helpers/owner-clicks.ts:118-122` (`until`), and a click's own limit is now 60 s (`:422`). The comment gives a reason (a Customize preview compiles the design). It applies to every step of all journeys, the OWNER-JOURNEYS-4 stretches included, so a page that takes 50 s to answer a Confirm now passes. Fix: keep 20 s for ordinary steps and pass 60 s only from the Customize preview, save and send steps; state it in the record.

**R6 (owed). Addendum items 9-11 of the fix brief are not done.** Section 5.

**R7 (product, medium). A design's title hides everything in it except the first record type.** `packages/postgres-provider/src/change-title.ts:66-75`: when a set contains a new record type the title is "<name>: new record type" and the "and N more changes" tail is dropped. The lane's own control shows the size of it: without that rule "Outgoing funds" reads "... and 2 more changes" (`OWNER-JOURNEYS-5.expected-red.json`, `change-title-record-type-first`). So "Dispatch orders: new record type" also creates the Customer bill record type, and by the function's reading a staff role or a second, unrelated record type carried in the same set would ride under the first one's name. The approver still sees every change under "Proposed changes" before confirming, so this misleads on the list, not on the decision. Smallest fix: keep the record type first and keep the count ("Outgoing funds: new record type and 2 more changes"), or name each further record type; the journeys' `designTitle` and the two controls change with it.

**R8 (product, low). The list's replacement loses focus and defeats its own status role.** The script replaces the whole `<section role="status">` (`surface-client.ts:72`, `component-registry.ts:2643`). A person whose keyboard focus is on "Withdraw" or on a "Ready on Decisions" link of another line loses it each time the list changes; a screen reader is not reliably told, because the live region itself is swapped rather than its content. Smallest fix: replace the `<ul>` inside the section and restore focus to the same line's control. Also: no pause while the tab is hidden.

**R9 (product, low). Decisions now reads the terms of every pending design to list them.** `apps/api/src/staff-identity.ts:535-561`: one `staff_review_decision` call per `customize` row, serial, in the listing's transaction; the list holds up to 64 such rows (`0208_staff_approver_raise.sql`, `LIMIT 64`), and each call takes a share lock on the release pointer row (`0092_staff_decision_kinds.sql`, `FOR SHARE`) that is held until the listing ends. With a handful of designs this is nothing; with dozens pending, "Find pending decisions" becomes slow and holds off a release switch for as long as it runs. The savepoint use is correct. Fix when it matters: compute the title where the request is stored, once.

**R10 (control, low). `purchase-click-designs-counted` no longer proves what its name says.** It now inserts `debts?.record('fixtureHostsStaffDraftWriter')` into the fixture and expects the exact-set check to fail. That shows `assertDebts` refuses an extra name (already a unit test), not that a design sent beside the browser is caught; the request-log control covers that. Rename it or drop it.

## 1. Is every step the owner's, in the browser, against the deployed processes?

Yes, by reading both journeys and every helper they call.

**What the hosting company does first** (`test/helpers/staff-browser-fixture.ts`, `staff-worker-process.ts`, `staff-deployed-processes.ts`):
1. Installs the tenant with its first company as database superuser: migrations, the compiled first-party release, the company's stock scope, and the owner's seat with every permission of that release (`:308-320`, checked `:448-470`). Counted debt.
2. Invites the first owner; the enrolment link is handed over (`:436-441`). Counted debt.
3. Starts the ERP and identity processes from `staff-main.ts` with their own logins (`north_star_runtime` and `north_star_approval_issuer`; `north_star_identity`), TLS files and rate key, and **sets `STAFF_ERP_DRAFTING=on`** (`:877-919`). Not counted, and see R1.
4. Starts the worker (`staff-main.ts services`, `STAFF_SERVICES=worker`) with the verifier login, **the database superuser `postgres` as its publishing login**, and a 1-second interval (`staff-worker-process.ts:29-34`). The helper calls this "the installer's publishing login"; the operations page does not say which login the worker's publishing connection should be. A deployment whose installation role is narrower than superuser is not shown by these journeys.

**What I looked for and did not find in the purchase, the sale or `owner-clicks-designs.ts`:** a database write, a call to the in-process identity object, a Node request, a fixture grant, a fabricated or service-applied approval, a seeded design or record, a swallowed debt. In deployed mode the fixture's writer, drafting service and publisher are objects that throw on any use (`staff-browser-fixture.ts:600-619`). The test's database handle is used for reads only (`stockMovements`, `netByRole`, `clickedDocument`). `evaluate` only reads.

**Limits of that statement:**
- The one-for-one request log covers the ERP only. Requests to the identity origin are left out of the page's log and nothing compares them (`owner-clicks.ts:155`). The journey holds `f.identity` (straight to the database) and a superuser pool; that they are not used for a step is by my reading and grep, not enforced.
- Typed, not clicked: the invitation link once; the ERP home address before each design, in the wait for live, and as the way back from Decisions (`owner-clicks-designs.ts:35, 323`). Stated in the record.
- The passkey is Chromium's virtual authenticator with automatic presence (`staff-browser-sign-in.ts:27-40`).
- One server process; no sales tax.

**Books and stock: by the database, not by the screen.** Each posting is read on its page before Confirm (stock rows with full names, debit and credit rows with account and amount, the payment application), and the page's own result line after ("Receive stock complete.", "Number SB-000001", "Applied 20.00 CAD Balance 0.00 CAD"). The end state of the claim sentences ("CAD 20 of stock paid from cash, nothing owed, both documents settled"; revenue, cost of sales, stock for the sale) is three SQL reads compared with literals (`owner-clicks-purchase.test.ts:263-287`). The owner never opens a ledger, a balance or a stock-on-hand page. Whether such a page exists for these record types I did not check. Fix or say it: one on-screen read of stock on hand and of the settled documents, or the sentence "checked in the database".

## 2. Sole-owner approval, and the second approver

- **Through the one link:** yes. The owner follows "Ready on Decisions" on the design's own request line (`followRequestLine`), presses Find pending decisions, picks the one row that reads exactly "customize · <name>: new record type", presses Review terms, then "Approve my own change"; the passkey ceremony runs in the browser. No address is typed for Decisions in the purchase or the sale.
- **With SOLE-OWNER-APPROVAL-1's confirmations:** they are shown, not read. The page builds the own-approval note (who is the only approver, the link to name a reviewer, recent departures, "the assistant drafted this", `staff-identity-http.ts:183-196`) and the button text; the journey checks only that the note exists and the button has that name (R3). The server binds the decision to the digest of the reviewed terms (`staff-identity.ts`, `begin`), which the page sends itself.
- **Second approver, "real refusal for the author?"** No: the owner is shown not to be **offered** their own design (zero `customize` rows on the owner's list while the second person's list has it, `owner-clicks-second-approver.test.ts:145-162`), with a genuine control (`second-approver-owner-not-offered` removes the other-approvers condition in migration 0209). No journey makes the author attempt the decision. The database refusal ("decision requires a separate approver") is tested elsewhere (`test/postgres/staff-owner-activation.test.ts`, SOLE-OWNER-APPROVAL-1's controls), not here. The approval is checked in storage as the second person's and not an own one (`:167-177`). That journey still types the identity addresses for Staff and for naming the approver (stated).

## 3. Product changes

- **`change-title.ts`:** uses only labels the change's own payload carries, cut to 80 characters, escaped where rendered (`component-registry.ts:2649`); nothing is looked up, so no other person's data can enter a title. Misleading case: R7.
- **Decisions titles (`staff-identity.ts`):** authority is right. The title comes from the terms the database returns for this signed-in person through the same function their Review terms uses; a row they may not review raises, the savepoint is rolled back and the row keeps the database's label, as before this packet. Cost and lock: R9.
- **The request list:**
  - Load: one whole Customize page every 4 s per open tab while a request waits on the worker; it does not fetch while waiting for a person. Capped at 30 minutes from page load. With the worker down, every such tab fetches for 30 minutes.
  - Session: not for ever. The cap is fixed at page load and the replaced list does not restart the script. Whether each fetch extends an idle expiry I could not settle; if it does, an unattended tab keeps a session alive at most 30 minutes longer.
  - On an expired session the fetch is redirected or refused and the list stops silently (same silent stop as R4).
  - Focus and screen reader: R8.
- **The link to the identity origin:** the address is `staff.identityOrigin + '/decisions'` from configuration only (`surface-runtime.ts:290-298`); the request's words can at most be the link's text. The words that become a link are matched from the fixed sentence start "Ready (for a reviewer) on Decisions" and escaped (`component-registry.ts:7160-7170`). I found no way for a request to steer the address.
- **Long closed lists** (round 1): the suggestions now carry the option's words and the form reader maps words that name exactly one option back to it, keeping an id posted by an older page (`surface-runtime.ts:5685-5697`). Correct; this closes W1 in the product.

## 4. F4: Customize opened during a release switch answers "Page not found"

- **Where:** `apps/web/src/surface-runtime.ts:5026-5040`: the page answers 404 when the `surface` named in the address is not among the active surfaces of the release the request was given.
- **How likely for a real owner:** each go-live is one chance, and an owner building a cycle makes four. The owner is most likely to be on Customize at exactly that moment, because the product now tells them to wait there, and the list's own fetches (every 4 s) hit the same window. The lane saw it once in roughly a dozen journey runs with a 1-second worker. I cannot size the window. The cost is small when seen (a second try works) and worse when not seen (R4: the line silently stops changing).
- **Smallest right fix, in order:** (1) find the cause with a test that opens Customize in a loop across a switch; I did not find it by reading. If Customize's surface is in both releases, the fault is the release read during the pointer move and belongs there; a retry in the browser would only hide it. (2) Independently, the list script must not stop on a failed answer: try again until its 30 minutes are over, and say on the line when the last try failed. (3) Put the owner's wait back on Customize in `waitUntilLive` once (1) is fixed, so a journey covers the product's own waiting page.

## 5. Owed from OWNER-JOURNEYS-4

| Item | State here |
|---|---|
| P1, hidden server error (addendum 9) | **Owed.** `apps/web/src/app-server.ts:991-993` is unchanged: `else fallback()` still answers 200. No control |
| W1, Location type filled with an id | Closed by the product change above; the driver's substitution branch is now dead code |
| W2, draft-writer sentence | **Owed.** Still "on the deployed product an owner cannot yet save or submit a design ... as database superuser" in `test/helpers/from-blank-debts.ts:230-232`, `from-blank-purchase.test.ts:307`, `from-blank-sale.test.ts:335`, false on this tree |
| W3, "From a blank company" headers | Closed: both headers rewritten |
| W4, CAD 25 not billed | **Owed and worse:** R2 |
| C1, control for the 4xx page check | **Owed.** None in either manifest |
| Addendum 11, a fast person in a search box | **Owed.** No browser case types and picks without waiting |
| Addendum 11, free shard numbers on the test files' first lines | **Owed.** The three files say 153, 154, 153; on this tree 153 already holds `hold-writers` and 154 holds `entered-units-posting` and `logic-block-rederive`, so the estimates sum to about 1250 s and 1090 s under a 30-minute job |

## 6. Controls, tests, limits

- New controls, genuine by reading: `long-list-words-exact`, `second-approver-owner-not-offered`, `decisions-row-names-design`, `change-title-record-type-first`. Weak: R10. The re-pointed OWNER-JOURNEYS-4 controls keep their meaning; the request-beside-browser control now sits after the designs.
- Removed without replacement: `assertReviewerApprovals` (R3). Nothing else in the two click tests is weaker; the accounting and page assertions are the same lines as in OWNER-JOURNEYS-4.
- Limits: R5. All new waits in the helpers are bounded (90 s for the request line, the pending row, and live; 60 s for the Live line; 90 s for a process to listen).
- No control shows that a step done beside the browser on the **identity** side would be caught (it would not be: section 1).

## 7. Joins: what must be done by hand

OWNER-JOURNEYS-3 and -4 are in neither batch, so either join carries all three packets. Trial merges in memory; no tree built or run.

**Onto `origin/packet/BATCH-248` (`402aa3e02`):**
- Conflicts git reports: `.github/workflows/ci.yml`, `package.json`, `test/helpers/reachability-producers.ts` (lists, producer order), `CI-EVIDENCE-ATTEMPT-1` and `CI-EVIDENCE-DOWNLOADS-1` manifests.
- Silent: the three click files' shard lines. 248 renumbered; its 153 and 154 hold `cancel-effects` and `move-kind-marked`, its highest shard is 162. Take three free numbers and change the first line of each file with the lists.
- Silent: `staff-browser-fixture.ts` and `staff-customer-credit.ts` merge without a conflict. 248's change (`402aa3e02`) makes the in-process review request wait for whichever worker took it, on exactly the path where the from-blank journeys record `fixtureHostsStaffDraftWriter`. The six counted debts of the from-blank journeys have never run on 248's fixture: run both from-blank journeys there.
- The W2 sentence rides through unchanged.

**Onto `origin/packet/BATCH-249` (`de76245d3`):** the same, plus
- `test/helpers/staff-browser-fixture.ts` conflicts in four places. 249 (TASKS-SURVIVE-3) added its own out-of-process ERP (`staff-erp-process.ts`, `erpProcesses`, kill and restart); this packet added `deployed`. Keep both: the in-process loop must start no instance when either is on, and the request handler must test both and still call `onErpRequest`. The control anchor `deployedErp.forward(req, res);` lies inside that conflict; recount it after resolving.
- `packages/postgres-provider/package.json` (both added an export) and `test/architecture/expected-red-live-target.test.ts`.
- Six product files merge silently with edits on both sides: `app-server.ts`, `component-registry.ts`, `surface-runtime.ts`, `customization-service.ts`, `surface-runtime-contract.test.ts`, `docs/operations/staff-signin.md`. The merged request list has one Withdraw form (counted). 249 changes what a confirmation from another process answers ("This review has expired"); the "one server process" limit in the claims should be re-read against it.
- 249's 153 and 154 are also taken; its highest shard is 170.
- Run all five journeys (three click, two from-blank) on the merged tree before the batch's CI is taken as their evidence.

## What I only inferred

- Nothing was run; all green figures and all control results are the lane's.
- F4's cause, and the width of its window.
- That the terms read used for Decisions titles writes nothing (I read its top level, not each kind's reader).
- Whether a fetch extends an ERP session's idle expiry.
- That a staff role can be carried in the same set as a new record type (read from the title function, not from what Customize can produce).
- Which login a deployment gives the worker for publishing.
- Whether an on-screen ledger or stock page exists for these record types.
- The merges inside this branch: I compared each with a clean merge and saw conflict resolution plus the stated `change-title.ts`; I did not read each resolution. The fixed-asset and clean-up files in the diff against 248B come from the BATCH-247 merge and were not reviewed here.
- Round 1's product commits other than the long-list change were read only where the journeys touch them.
- The control anchors of the two manifests were not recounted in the merged trees.
