FIX LANE OWNER-JOURNEYS-5. Continue branch packet/OWNER-JOURNEYS-5 from its current tip (git fetch origin; git switch packet/OWNER-JOURNEYS-5; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/OWNER-JOURNEYS-5.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS (continue the packet; write the words JOURNEY-ROUND-2 in the record when this round is finished):
1. Merge origin/packet/BATCH-247 (80fd6713b or newer); check that plan.predecessors is in archiveInDependencyOrder. Run the purchase journey FIRST, before anything else. If it is refused again, print the worker log, find the exact cause and fix it if it is in the clean-up order (you may edit that file now); otherwise STOP with the cause.
2. Merge origin/packet/OWNER-JOURNEYS-4 (4e0ab5060, its finished review round) and origin/packet/BATCH-248B (newest).
3. Both journeys and the second-approver journey green, each twice, on the final tree; all purchase and sale controls run red and restored.
4. F3: a pending design's row on Decisions and the request line on Customize name the record type and say in words what changes ('Outgoing funds: new record type'), not a cut diff text and not 'Linked change'; only what the reader may see; the assistant's and the second approver's views say the same. Test and one control.
5. Customize's 'Ready on Decisions' is a link to Decisions (the configured identity address, never built from user input). The journey clicks it instead of typing an address.
6. F2: do NOT raise the limit. Waiting must not need reloads of Decisions: the Customize request line already changes by itself; say there plainly what the owner is waiting for. List anything further.
7. Update both claims word for word to what is now true, with the two operator steps. Claim 3 may say that the owner built and ran a purchase alone only if it passes twice. Say whether the two journeys are two companies or one.
8. The limits of the claim stay in it: one server process, no sales tax, STAFF_ERP_DRAFTING=on.

===== REVIEW =====
(No review yet: these are the orchestrator's rulings on the STOP at 80f31ec9c.)
F1 is found and fixed. archiveInDependencyOrder could start a group twice when an entity type without probe records finished during the start-up pass, so a parent was archived before its live child. Fixed on origin/packet/BATCH-247 (3f7353e6e; control publish-speed-3-started-once), tip 80fd6713b.


===== ADDENDUM (binding, same round): OWNER-JOURNEYS-4 WAS ACCEPTED; DO THESE IN THE MERGE =====
9. P1 of the review below: the bare catch in apps/web/src/app-server.ts answers 500 with the fallback header, in that catch only, so a thrown error is never hidden by a second submit. The journeys fail on it. One control.
10. W1: say that the Location Type box is filled from the suggestion's value, or let the driver pick words now that your long-list fix exists (better). W2: the draft-writer sentence is no longer true on this tree: remove or correct it in the record, from-blank-debts.ts and all four journeys. W3: headers claim only what is shown. W4: the sale says that the CAD 25 received is not billed. C1: a control for the 4xx page check.
11. Its must-dos for the port: the free shard numbers also on the first line of each click test file (those lines merge silently); the eight listed conflicts; all four journeys run on the merged tree. One browser case types and picks in a search box WITHOUT waiting, as a fast person does, and gets the right record.

VERDICT: ACCEPT 4e0ab5060

Independent read-only confirmation of the fix round of `origin/packet/OWNER-JOURNEYS-4` at `4e0ab5060` (code head `d5fd961e7`; the tip commit changes only the record). The first review (of `6d25b1964`) is kept beside this file as `OWNER-JOURNEYS-4.r1.md`. Nothing was run: no test, no control, no CI. Every "genuine" and "closed" below is by reading; every run figure is the lane's own.

Short version: every blocking and high item of the first review is closed in code or disposed as ruled (H1 stays an open product defect, now stated; H5 is the integrator's). The two claim sentences are true with one omission (W1). The request-log check is tight: I found no way for a request beside the browser to pass it. The wait added for the search box matches what the product does on purpose and hides no wrong pick. Nothing blocks the merge. Four wording fixes (W1-W4) and one small product fix (P1) should ride the port; the port itself has three things git merges without a conflict that are wrong afterwards (section 6).

## Findings, worst first

**P1 (medium, product, this packet's own change). An exception in the editor's in-place path now answers 200 and nothing sees it.** `apps/web/src/app-server.ts:953-956`: `catch { if (taskFragment) 500; else fallback(); }`, and `fallback()` (`:895-898`) answers 200 with the "repeat as the page" header since this packet (it was 409). The catch is bare and it sits on the clicked path: every search-box lookup and every pick in the document editor goes through it. Scenario: a later change makes `submitSurfaceRuntimeFragment` throw whenever a product is picked on a line. The server answers 200, the page script repeats the pick as an ordinary whole-page submit, the driver's `choose` accepts a whole-page answer by design (`owner-clicks.ts:517-524`), and both journeys stay green; a person sees the whole form reload on every pick and no log or status shows why. Before this packet the same case was a 409 and a console error. The first review filed this as L1; it is the one place where a status code hides an error. Claim 4 stays true as worded (the server gives no error answer there, so the check has nothing to see), but it does not cover a server exception on the in-place path. Smallest fix: in that catch only, set the fallback header and answer 500 instead of calling `fallback()`. The script decides by the header before the status (`surface-client.ts:337`), so a person still gets the page repeat; the journey and any monitor then see the error. One control: make the fragment handler throw, expect "answered 500". Not blocking: the first review's L1 was ruled out of this round, the code is unchanged since then, no wrong data is stored, and the page path applies the pick correctly. Orchestrator's decision: fix in the batch (one line and one control) or file.

**W1 (medium, claim). "By clicking only: the one warehouse" leaves out that the Type box gets an internal id the driver reads from the page's markup.** `owner-clicks.ts:442-452`: for a box with a suggestion list, `fill` finds the suggestion whose words are "Warehouse", reads its `value` attribute (`northstar.app:option.warehouse`) and types that. A person picking the suggestion ends with the same id in the box, so the result is the same, and the record says so under "Remaining debts". But claim 3, which lists the exceptions to "by visible name", omits it; the driver's header still says "Nothing here ... reads a hidden id from the page" (`owner-clicks.ts:15-17`); and it is not counted. I checked which fields take this branch: lists longer than five options (`component-registry.ts:4573, 5321-5325`); in the standard definition only Location type (9 options) is on a clicked form, so by that reading it happens once per journey, in the warehouse stretch. I did not check the fields the four published designs add; if one of them were a list longer than five on a clicked form, the same branch would be taken there with nothing to show it, which is why the count or the guard below matters. Smallest fix: add to claim 3 "the Location type box is filled with the option id its suggestion carries (filed: a person sees that id)", correct the header comment, and either count it (a seventh debt, 1) or have `fill` fail if it takes that branch for any label other than "Type".

**W2 (medium, claim, appears at the port). The sentence "on the deployed product an owner cannot yet save or submit a design; the test runs that service itself, as database superuser" is false on the batch tree.** It is true at this head. On `origin/packet/BATCH-248B` the fixture drafts through the production drafting service on the runtime login (`staff-browser-fixture.ts:480-537` in the trial merge), and the debt name is recorded only because nobody has retired it. What is true there: `staff erp` defaults to `STAFF_ERP_DRAFTING=no-storage` (`apps/api/src/staff-main.ts:449` on the batch), which refuses to send a design that adds a record type for review; the fixture runs with storage reviews on. The sentence is in the record (claim 5), in `test/helpers/from-blank-debts.ts:229-235` and in the comment above `assertDebts` in all four journeys; none of these conflict, so git carries the false sentence through. Smallest fix at integration: "as deployed by default (`no-storage`) an owner cannot yet send a design that adds a record type for review; these journeys run with that setting on", and settle "as database superuser" from the merged fixture: save and send-for-review run on the production drafting service (`:542, :595`), but the worker's request step is still run by the fixture itself (`prepareRequested`, `:586-600`), so say exactly that.

**W3 (low, claim). Both click test headers begin "From a blank company the owner enrols..."** (`owner-clicks-purchase.test.ts:39-40`, `owner-clicks-sale.test.ts:43-44`) while claim 3 says neither may yet say "from a blank company" (the hosting company installs the tenant and company and invites the owner). Smallest fix: "In a company with no location and no design yet, ...".

**W4 (low, claim). The sale sentence and the limits list do not say the supplier is never billed**: CAD 25 stays in received-not-billed at the end (asserted in the sale test, `accrued_liability: '-2500'`). "Nothing owed by the customer" is true; add "CAD 25 received and not yet billed by the supplier" to the limits line.

**C1 (low, evidence). What the record's evidence does not cover.**
- The fix for the hosted red has not run on a hosted runner; the lane's three plus nine green runs are on the lane's machine. The cause of the one hosted red is inferred, not shown (its output is lost, as the record says). If it reds again, the error now carries the step.
- No control shows that a page answered 4xx fails the journey (M4), and `reviewerIdReadFromStorage` and `designChosenByStoredId` have no control of their own. By reading, each would red through `onResponse` or `assertDebts`.
- `test-lock-observability` 18/20 and `repository-hygiene` 35/36 in the lane (explained by the sandbox); the batch's CI must show them whole.

## 1. Each earlier item

| Item | State | Where |
|---|---|---|
| B1 first location clicked | Closed. Both journeys click Locations > New > Code, Name, Type > Save inside a logged, sticky stretch, before any design; `createLocation` is not called when the journey clicks. Control `sale-click-location-beside-browser`. One caveat: W1 | `owner-clicks-journey.ts:178-187`, `staff-planning-session.ts:69-71`, tests `:72-82` |
| B2 full labels | Closed. `assertShownRows` compares the whole row with literals and refuses any id-shaped cell; the form that accepted an id is gone. Control `purchase-click-record-label` | `staff-record-pages.ts:635-656` |
| B3 draft-writer sentence | Closed at this head; see W2 for the batch | `from-blank-debts.ts:229-235` |
| B4 controls measured | Closed by the record: ten entries red then restored at `d5fd961e7`, two re-pointed entries of other manifests at `c1c6e116f`. Not re-run by me. All ten anchors match exactly once at head and in the trial merge with the batch (counted) | record, "Controls" |
| H1 sticky routing | The operations page now says a restart, deploy or crash is not covered and calls it a product defect. It is not on the scoreboard; the rulings did not ask for that. Still an open product defect before a customer | `docs/operations/staff-signin.md:28-38` |
| H2 one process | Closed: "one server process" in the claims, both headers and the operations page; no "two replicas" claim remains (grep) | |
| H3, H4 named debts | Closed. Three new names, recorded where the step happens, counted, asserted with exact counts in all four journeys. The counts cross-check each other: 8 writer calls = 4 designs × (save + submit), and `assertReviewerApprovals(…, 4)`. "Alone" is not claimed | `from-blank-debts.ts:17-19, 133-147`, `staff-customer-credit.ts:24-25`, `staff-fresh-inflow.ts:111-112`, `staff-passkey-review.ts:288-289, 320-322` |
| H5 shards | Unchanged (153, 154), left to the integrator as ruled; see section 6 | |
| M1 request log | Closed; section 3 | `owner-clicks-journey.ts:86-122` |
| M2 sale reads title and sentence | Closed, with control `sale-click-receive-summary` | sale test, Receive stock |
| M3 limits | Closed: no per-test limit applies (neither file passes `timeout`; `run-postgres-suite.ts` has no `--test-timeout`, grep). The job limits are stated with hosted times. Nothing raised: `.github`, `scripts` and `run-postgres-suite.ts` are unchanged since the first review, and the driver's waits are the same length (20 s; 50 × 200 ms where it was 100 × 100 ms) | |
| M4 no exemption | Closed in code: every answer ≥ 400 is a problem, the page itself included, from both the page event and the browser's own network record. No control (C1) | `owner-clicks.ts:149-161, 256-266` |
| Ruling 6 close | Closed. `closeInOrder` runs every step, `rm` included, and collects a step that throws at once; the fixture's `finally` holds only that call. Unit test and a genuine control | `close-in-order.ts`, `staff-browser-fixture.ts:750-768` |
| Ruling 7 | Closed: "visible or accessible name"; no 4xx exemption | |
| Ruling 8, 8b | Closed as far as a lane can: cause found by making the failure say its step, fixed in the driver, diagnostics added to the gate (`expected-red.mjs:598-606` only lengthens a message). Hosted proof missing (C1) | |
| Ruling 9 | Closed: the two sentences are the first review's, changed only for the warehouse | |
| L1 | Open, now P1. L3-L5 unchanged, filed | |

## 2. The two claim sentences

True word for word, with W1 as the one omission inside a stretch called clicked.

What I checked in the clicked stretches: no `page.request`, no `context.request`, no `dispatchEvent`, no forced click, no script that writes to the page. `evaluate` only reads (a `<details>` open state, label words, whether a field is a select, the search box's answer number and busy mark, the box's kept value). The one address typed is home, twice per journey, stated in claim 3. Permissions: nothing is written; a missing grant would be recorded as a retired debt and fail (`staff-planning-session.ts:200-207`). The test's own traffic in those stretches is SQL reads only.

"It read each amount on the page before confirming" holds for every step that moves stock or money. Three confirmations show no amount and are read by title or sentence only: Open and Mark ready (both journeys) and Bill lines (sale; the 33.06 is read on the draft before Issue). That was so in the first review and is how its author wrote the sentence.

Not clicked and not among the six counted debts, but stated in the record's prose: the reviewer's invitation (built addresses, fields by internal name) and go-live by the worker. The owner's own enrolment and passkey sign-in happen in Chromium with a test authenticator; not re-read by either review.

## 3. The browser check, and the wait that fixed the hosted red

**Can a request beside the browser pass?** I found no way. The listener's list and the page's own list are compared as exact counts of method + path, in both directions (`owner-clicks-journey.ts:86-122`). A request the test sends is in the first list only, whatever headers it carries; Playwright's own request API raises no page event, so it is caught too; a request from the reviewer's browser or a second tab is caught the same way. A test request could hide only behind a page request that the page logged and the server never received, and such a request is itself a "blocked or failed" problem. The browser cache is off, so nothing the page asks for is answered without reaching the server. Both stretches open the listener's window before the page's (`recording = true`, then `watch()`), so a stray request at the edge fails loudly rather than slipping. Limits, all stated before: only the ERP listener is seen (SQL, the identity service and the worker are outside); only the owner's page is watched; the designs stretch between is not logged.

**Is any error tolerated now?** One: P1. Otherwise no: console errors, page errors, failed or aborted requests, any answer ≥ 400 and any other origin all fail, with no filter. The one `catch` in the driver (`owner-clicks.ts:534`) only covers reading the box while a page is loading.

**Does the wait hide a defect a person would meet?** No, by reading.
- Dropping an older search is the product's intent: a newer search aborts the older one, an aborted answer is dropped, and only the newest answer is applied (`surface-client.ts:376-425`). The journey's rule "any aborted request is a problem" was stricter than the product. The fix makes the driver slower, not the check weaker.
- Wrong pick: a click on an offered record while a search is still answering is held and taken only if the newer answer still offers the same record; the held value is bound to the record id, not to a position (`editor-controls.ts:400`, `surface-client.ts:410-413, 440-446`). A fast person cannot get a different record. If the newer answer no longer offers it, the click does nothing and the box keeps the typed words.
- The driver also checks after each pick that the box shows the chosen name, and fails on two offered records with the same name.
- What is lost: no browser test now types before the first list arrives or picks while a search is answering. That path is covered only at the server (`test/integration/surface-data-binding.test.ts:7768, 8077`). A follow-up step that types without waiting, with aborted lookups allowed for that step only, would cover it.
- The wait itself is sound: it keys on the box's busy mark and on the answer number the server echoes moving past the number seen before typing, so it cannot pass before the typed search has answered (`owner-clicks.ts:476-510`).

## 4. Product changes

- `packages/postgres-provider/src/record-labels.ts` and `document-stock-executor.ts`, `apps/web/src/plain-refusals.ts`, `surface-contract.ts`, `component-registry.ts`: byte-identical to accepted UI-GAPS-1 `3ec8de4c9` (no diff from that commit). The lane changed no product file in this round. Read once more for the question asked: labels are read as the signed-in person through the record type's own registered query, for any record type; a record or field the person may not see becomes "a record you cannot open", never an id or a name; ids stay in the bound input and digests. One note: every failure of the label read, a database error included, is shown as "a record you cannot open" (`record-labels.ts:147-149`), so an outage reads as a permission. Display only; low.
- `apps/web/src/app-server.ts` (409 → 200) and the icon line in `surface-runtime.ts`: unchanged since the first review. P1 is the open point.

## 5. Controls, tests, limits

All ten controls are genuine by reading; each mutation leads to its declared message and nothing earlier in the journey would red first:
- `purchase-click-wrong-amount`, `sale-click-missing-posting`, `purchase-click-disabled-button`, `purchase-click-swapped-headings`: as in the first review.
- `purchase-click-request-beside-browser` (replaced): a second `GET /` with a Chrome user agent; the listener then holds one more `GET /` than the page. Genuine for exactly the case the first review said was missed.
- `sale-click-location-beside-browser`: the Node transport with the owner's cookie during the warehouse stretch. Genuine.
- `purchase-click-record-label`: the label without its code; reds on the receipt row. It shares its message with the wrong-amount control; the assertion is the right one.
- `purchase-click-designs-counted`: two of four records removed; reds on the count.
- `sale-click-receive-summary`: the sentence reversed in the product; reds on the sale's new assertion.
- `close-in-order-throws-at-once`: the step called outside the promise chain; the unit test rejects with the declared message.

No test is weaker and no limit is raised (checked by listing every line removed from the two click tests and the driver since `6d25b1964`, whitespace ignored: only the replaced user-agent log, the id-or-name row form and the three-name debt list went). The from-blank journeys now assert six counted debts where they asserted three names; `assertShownRows` is stricter; the REVERSE-1 control was re-pointed with the minimal edit after UI-GAPS-1 moved its line.

## 6. Port onto `origin/packet/BATCH-248B` (`3f1ca0002`)

Trial merge in memory (`git merge-tree`); no tree was built or run.

- **UI-GAPS-1 is in both, identical**: the merge base is its tip `3ec8de4c9`. No double application.
- **The port carries OWNER-JOURNEYS-3 too.** `562a73cd3` is not in the batch; `git log BATCH-248B..OWNER-JOURNEYS-4` is 29 commits, from OJ-3's four through this round. The batch's from-blank journeys are still the OJ-2 version.
- **Conflicts git reports (8 files)**: `.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test/architecture/test-lock-observability.test.ts`, `test/helpers/reachability-producers.ts` (lists: follow producer order); `test/helpers/staff-browser-fixture.ts` (one hunk, two option blocks: keep both); `test/evidence/REVERSE-1.expected-red.json` (both sides re-pointed the same control, at the same line; each side's anchor matches once in the merged `surface-runtime.ts`: keep the batch's); `test/fixtures/section-blocks-s1/golden-renders.json` (regenerate).
- **Silently wrong 1: shard numbers.** The batch uses 150 to 170. The two test files' first lines (`postgres-153`, `postgres-154`) come over without a conflict and would put the journeys beside `hold-writers` (153) and `entered-units-posting` plus `logic-block-rederive` (154). Next free: 171 and 172; change the two header lines together with the lists.
- **Silently wrong 2: the draft-writer sentence** (W2).
- **Silently wrong 3: "Alone awaits the owner's ruling"** in the record. The batch contains SOLE-OWNER-APPROVAL-1 (`cec33da59`); the ruling exists. The journeys still name a second person and probe that the author is refused (`staff-passkey-review.ts:306-316`). With a second eligible person present that refusal should still hold, and the batch did not touch that helper, but it is unproven until run.
- **Loud if wrong, must be run on the merged tree**: `fixtureHostsStaffDraftWriter: 8`. The batch rewrote where the fixture records it (call sites at `:542, :595, :685, :687` of the merged file against `:481, :589, :591, :601` here); by reading, a save is one recorded call and a send-for-review is one (`:542, :595`), so 8 should hold if each design is saved once; only a run settles it.
- **Checked clean**: all ten control anchors, and the four of `OWNER-JOURNEYS-2.expected-red.json` (edited on both sides, merged without a conflict), match once in the merged tree; the batch's product changes touch none of the page words the journeys pin ("Back to order", ": done", "complete.", "Show open balances", "Review payment", "Applied", "Save draft", "Mark ready", the confirmation step mark); the 409 → 200 lines and the icon lines merge as intended; `staff-fresh-inflow.ts` merges both edits.
- After the port, run both click journeys and both from-blank journeys once on the merged tree before the batch's CI is taken as their evidence.

## What the program may tell the owner on this evidence

"2 of 2 cycles are clicked by an owner in a real browser, after a test posts the four designs of each and a second person approves them." Both sentences in the record stand, with W1 added. Still not true: "from a blank company", "built", "alone", "on the product as deployed". What remains before those words: the four designs built by clicking the Builder; the reviewer and each approval chosen by visible names; the default deployed setting able to send a design that adds a record type for review; a Location type box that shows a word, not an id; confirmations and Tasks that survive a restart.

## What I did not check

- Nothing was run. Controls, gates and times are the lane's.
- Whether Chromium asks the server for anything that raises no page event (it would fail loudly, not pass).
- The owner's enrolment and passkey sign-in; `ownerPageFor`.
- The merged tree beyond the points listed; no batch-side file was read in full.
- Whether a search-box lookup that falls back to a whole-page submit would pass or fail the driver's wait (P1 is certain for a pick, uncertain for a lookup).
- Hosted runner behaviour of the new waits.
