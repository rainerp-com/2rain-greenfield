Verdict: ACCEPT
3427c2ccb5696dbf60b2231056a82077b459a193

Round 1. Base origin/packet/BATCH-254 1e96c8c14 (merge base 66bd5ac12). Reviewed: 16d1d88ae, c882b74fe, 481444e86 and the records; 779fc4567 was accepted before.

## Blocking defects
None.

## What was checked, and how
1. **Nothing kept can answer for another company, person or release.** What is kept hangs on the parsed definition object, and `normalize.ts` returns the same object only for the same bytes, compared in full. The page reads the live definition from the database on every request (`staffPageDefinition`, `ACTIVE_STAFF_DEFINITION_SQL`), so a go-live or rollback brings other bytes. The four kept results (`catalogDefinition`, `stockCostInputs`, `priceRuleOffers`, `additionOffers <type>`) are functions of the definition alone. Rights are applied afterwards on every request (`previewEligibility`, `readableAdditionOffers`, the `readable` set). The drafting service is one tenant and environment per process, and `#context` refuses another. Tokens still bind person, pointer, fence and policy.
2. **Same answers.** Pure functions run in my own folder on 27350d567 and on this tip, four definitions: the shipped application, one with one owner-built type, one with several (orders, stock with cost, clocked time, open approval, booking), and the same with a price rule and a supplier bill. 167 digests are equal: every choice list of the page, the whole of `customizationTargets`, and the changes with their applied results for the linked record with each stock plan, settlement, booking, price rule, additions and move approval.
3. **Frozen.** Every object reached from the shared projection, the kept definition, the additions and the price lists is frozen (48,605 objects in the largest company, none writable). Drafting on the shared projection gives the same result as on a private copy, throws nothing, and leaves it unchanged. The AI drafter, terminal and import make their own projection and never receive the kept one.
4. **Memory.** After 12 releases, 8 definitions and 8 projections were alive: a dropped parse takes what was kept with it, and the next opening works it out again. Heap 119 MB before, 248 MB after eight, 255 MB after twelve.
5. **`only` in `lineStockTargets`** equals the filtered full list for every record type of the four definitions.
6. **Head start.** It runs with the opener's own context, on the drafting service's own pool (3 connections, short reads, none held during the compile), outside the request's snapshot. It only reads. Ten openings give one start. A go-live in the middle ends it (`active.releaseId !== releaseId`). A failure is caught and forgotten. `close()` drops one that has not begun.
7. **A save still checks everything.** `#draft` still reads the live pointer, compares the preview's release, fence and policy, runs `#assertCurrentBase` and `#reproduce`, and compares every step's root with its record. A step is found only by the digest of all its inputs, and refusals are never kept. Real compile of five changes: head start 8.2 s, the same request again 0.13 s; the server's main thread was held 0.2 s at most.
8. **Controls.** All four are genuine: each `original` occurs once, and with each change applied the same question gave the wrong answer the test names. The `original` text of 248 older controls in files this packet or 779fc4567 changed still occurs exactly once.

## Not blocking
1. **A company with more than 32 live changes gets no help and can wait twice.** The step store holds 32 steps (`createSandboxStepCache`), and a longer chain pushes out its own first step. Run with a counting compile: 32 changes, the save compiles 0 again; 33 changes, all 33 again; 40, all 40. The head start then does the whole work for nothing, and a save pressed meanwhile waits for it and starts over. The limit is older; the double wait is new. Fix: no head start when the chain is longer than the store, or a store that grows with the chain, with a test at 33. Do this soon: every published design adds one.
2. The record says a head start costs "about 3 s of one core". That holds after a go-live. After a restart of the ERP the first opening compiles every live change (8 s for five here). Say so.
3. A release whose head start always fails (time limit of 90 s, a lineage that does not reproduce) tries again at every opening, silently, and holds the one draft slot each time. One log line and a short pause would do.
4. The head start takes the running slot of the draft queue, so with five people saving in the same seconds the fifth can read "Several changes are being previewed right now", where before the sixth did.
5. `stop()` drops only a start that has not begun. A running compile child keeps the process alive until it answers, at most 90 s.
6. `customization-service.ts`: `readyToDraft` was put between `draftStaffPreview` and its comment ("a staleness check, never an authorization credential"), which now sits on the wrong method. Move it back.
7. No test runs `readyToDraft` in the service: a go-live before the timer, a caller without a staff session, and "it writes nothing" are proved by reading only. One PostgreSQL test would settle them.

## Join notes for BATCH-257 (on origin/packet/BATCH-256)
- Text conflicts with 256: `package.json` and `test/helpers/reachability-producers.ts` (regenerate with regen-shared), and the imports of `booked-record-draft.ts` (keep both). Same three with GREEN-TAG-1; BILL-AT-CAP-1 adds `ci.yml`; BOOKED-STAGES-1 adds `app-server.ts`; RETURN-PART-2 has none.
- I ran the joined code of 256 and this packet: drafting on the shared projection equals drafting on a copy, nothing is thrown, all older control texts in the touched files occur once.
- COST-MANY-1: its costs box is worked out inside the kept additions; still a function of the definition alone. Its form "Costs on a record type" is on the older Customize screen, which reads every target anyway.
- SHARED-NAMES-1, SCHED-3A: nothing of theirs works out targets on opening.
- **BOOKED-STAGES-1**: opening stays cheap (`bookedApproverRoles` reads roles only). Its Preview does not: `contract-draft.ts:94` works out `customizationTargets` whole, at lines 102 and 287, on a definition being changed, so nothing is kept: about 3 s each with ten types. Give it the one list it needs (`documentTemplateTargets`, and the customer link's) and time Preview with ten types.
- RETURN-PART-2: put `partReturns` inside the kept `additionOffersOf`, not beside it. Its `lineStockTargets` can return two entries for one line table: keep `only` before the additions, and keep the test "the stock choices of one type" with a type whose lines already take stock (today's test has none).
- GREEN-TAG-1 adds three lists to `customizationTargets`: the page no longer pays for them, the AI drafter and the terminal do.
- BILL-AT-CAP-1: git may leave its older `probe` in `priceRuleTargets`; keep `oncePerRelease`.
- Rule for every later form: read `releaseAuthored(definition)`, never `canonicalAuthoredProjection`; a new input of a kept result that is not in the definition (a person, a right, a date) must stay outside it. The first test of `customize-open.test.ts` guards the Builder's check only; add one that a plain opening never calls `customizationTargets`.

## Not verified
No database, browser or test suite was run here. Not checked by running: the clicked times, the page's HTML, the head start against a real go-live, full CI. My compile ran without Node's permission flags, because the shared packages lie outside my folder.
