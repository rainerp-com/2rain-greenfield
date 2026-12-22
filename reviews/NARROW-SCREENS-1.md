Verdict: ACCEPT
7d51dca8de0bd4624e7dd592fc6b217caae2c113

Round 2, by reading only (nothing was run, no page was drawn). Read: the packet's own commits after `14fe65984` (`f9150cb3f` to `7d51dca8d`). Left out: the BATCH-251L billing work that merge `20103633d` brought in. A trial merge into `origin/packet/BATCH-253` (`6c350416c`) was made in memory.

## The two blocking defects of round 1
- **B1, money columns out of view on the page that posts: CLOSED.**
  - `surface-runtime.ts:7387` gives each review cell its column label. `ledger-styles.ts:1330-1335` shows each row as label and value pairs below 900 px. Nothing scrolls sideways there any more, and long values wrap.
  - It is one renderer, so it covers stock, journals, transfers, revenue runs and open items (`document-stock-executor.ts:318`, `ledger-capability-executor.ts:752`, `inventory-posting-capability-executor.ts:183`).
  - Confirm comes after the pairs. The table roles are written out, so a screen reader keeps the headings.
  - Test: the walk takes stock with cost and asserts each Frozen value is wholly on the screen (`narrow-screens-walk.ts:90-98`). The control `narrow-posting-figures-out-of-view` removes exactly the pair rules. Genuine.
- **B2, the measurement skipped everything in a Task sheet: CLOSED.**
  - `measure-narrow.ts:76-96`: the sheet's own width and edges are checked. Only a table wrapper, print table, `pre` or named region that scrolls excuses its content, and nothing does on a confirmation page.
  - A 900 px figure is planted in the Receive sheet and must be reported (`narrow-screens-walk.ts:70`). The control `narrow-sheet-excuses-its-content` puts the old excuse back. Genuine.

## The other rulings
- Buttons never break inside a word: CLOSED (`ledger-styles.ts:1321`, checked at `measure-narrow.ts:151-165`, control `narrow-button-word-broken`). One word longer than its whole row can still break; that is right.
- One refusal and one warning are walked: CLOSED (not enough stock at Confirm; the check ran out).
- `@@BROWSER@@` is filled in: CLOSED, with one unclear count (note 4).
- The assistant button over "Back to record", found by the lane, is fixed with room below the card (`ledger-styles.ts:1325`, `:1340`).

## Is the class closed?
Yes for the page that posts and for the Task reviews in this packet: a review row on a phone becomes a card with every figure labelled. Three confirm places are still not covered. None posts to the books in a way that hides a figure without a sign, so none blocks.
1. **"Review lines to add"** (`surface-runtime.ts:3647-3694`, button "Confirm fill"). A bare table in the app shell: no wrapper, no labels, almost no space between columns. With many columns the whole page scrolls sideways. It writes lines, prices included, onto a draft that can still be read and changed. The record says this table "scrolls without a cue"; it has no scroller of its own. Give it the same pairs.
2. **The assistant's "Yes, do it" card** (`assistant-panel.ts:250-262`). The same stock and journal review as a bare table. The panel lets text break anywhere, so nothing is hidden, but with 8 or 9 columns a figure can split over two lines. It is as narrow on a desktop. Use pairs here too.
3. **The charge preview of BATCH-253**: see the join notes.

## Wide layout
Unchanged. All new layout rules sit inside `max-width:900px`; on wide screens the confirm table only gains roles and labels. The SECTION-BLOCKS golden differs from round 1 only in the stylesheet hash (compared page by page, 10 of 10).

## Non-blocking notes
1. Printing: `ledger-styles.ts:1325` also matches print pages (`body.standalone.print-page`) when the assistant is mounted, and A4 counts as narrow. The bottom space goes from 12 to 76 px, so a document that just fills its page may print an extra empty page. Use `.standalone:not(.print-page):has(...)`.
2. The measurement still excuses a sideways table wrapper inside a sheet. No Task review here has one that scrolls on a phone.
3. `.review-pairs` works only directly under `.standalone__card`. Free the rules from that parent so the three places above can use them.
4. The record gives 182 browser tests for the first build and 105 for this round, and calls both "the default folder". `playwright.config.ts` leaves out the operations and surfaces specs (order entry, receiving, inventory, the composed journeys, `look`). Read it as: about 77 were not run again after the button rule and the confirm markup changed. The full CI must answer.
5. The re-pointed control `sale-preview-read-from-page` keeps the same mutation and its text occurs once. The record does not say it ran red again.

## Controls
All five are genuine and each `original` occurs once, on this tip and in the trial merge (32 and 40 controls on the touched files checked). No older test was weakened: three tests that read bare `<td>` now also accept attributes, and compare the same values.

## Join notes (batch 254)
- Conflicts with BATCH-253: `package.json`, `.github/workflows/ci.yml`, `scripts/run-matrix.sh` (postgres-189 and -190 are taken; 253 already goes to at least 200) and the SECTION-BLOCKS golden. Renumber, then regenerate; never merge the golden by hand. Any later stylesheet change moves its hash again.
- `ledger-styles.ts`, `surface-runtime.ts` and the three staff files merge without a conflict. Keep the NARROW-SCREENS-1 block LAST in the shared stylesheet: several of its rules win only by order. FILL-FROM-FILE-2 and AGEING-STATEMENTS-1 also add to that file.
- **Do at the join:** BATCH-253 brings a new review before Confirm that git will not flag: `surface-composition.ts:4973` in the merged tree, `data-task-step-preview`, the charges about to be drafted (Price rule, From, To, Amount, and "On the draft"). It is a bare table in a sheet, no labels, no wrapper. On a phone its columns run together, and with a long rule name the last ones can go past the sheet's edge. The total is in the sentence above it. Give it the pairs and add it to the walk.
- AI-IMPORT-S1 adds a bare "Totals" table (in the file / in the records) before its confirm. Same treatment.
- After the join, search the tests again for exact `<tr>`, `<td>` and `<tbody>` on the confirmation page. In the trial merge none is left that reads that page.
- Run on GitHub: both narrow-screens files, all browser jobs, `from-blank-sale` with its control, `open-item-issue-confirmation`, `staff-receipt-payable`, the staff settlement journeys, and the five controls.

## Not verified
- Real widths and looks; Safari, a real phone, a screen reader, a printed page.
- That the tests and controls pass or go red as the record says.
- Pages the record lists as not walked (Customize, assistant, reports, customer links, confirming a decision, dark colours).
