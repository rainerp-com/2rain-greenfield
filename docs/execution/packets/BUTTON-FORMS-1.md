# BUTTON-FORMS-1 — the form of a button: one ask under the other, and a link that opens it filled in

Status: CODE FINAL
CI tier: pull request
Branch `packet/BUTTON-FORMS-1` from `packet/BATCH-286` 20055a1c5b. No migration, no function, right, role or package. The real sign-in is not opened wider.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The button block and the block "over the ticked rows", both widened for all their buttons. Yes: a company adds a button in Customize, on any record type, and it has this form and can be linked to. Nothing here names a button, an ask, a record type or a page; the proof is a made-up type and button (`test/helpers/button-forms-world.ts`).

## 1. The form
One place draws an ask for every button: `apps/web/src/ask-fields.ts`, in the marks and styles of a record's own form (`form-fields`, `form-field`). The label is above its box and names it; one ask under the other; the explanation, the refusal and "From the link" stand under the box; a number, day or yes/no is short, a choice or name middle, a long text wide. A group of lines stays a table on a desk, as the lines of a record do: there several asks do stand in one row, each under its heading. On a phone it is one box under the other, and shows the lines that hold something or that a link or a refusal is about, and one empty one; that one filled, "More lines" brings the next, without script. It is used by the form of a button (`step-button.ts`) and by the ticked rows (`tick-actions.ts`), whose choice buttons were drawn over their words. The tables of the review ran together as well: cured by style alone.
- **A refusal beside its box:** what is missing or no number, day or choice: always. A refusal of an engine: where the engine says which ask it is about (`problemAt`; merging, filling lines, a changed break do). The others stand above the form, as before.
- **An explanation under its box:** where the engine says which (`hints` takes `{ ask, says }`); nine explanations of eight engines do.
- A Task (the other kind of button) already had labels above its boxes and is not changed.

## 2. The link
`packages/canonical-model/src/button-link.ts` is the one place: `buttonLink` makes the address, `readButtonLink` reads it; a scan's own address (`start`) moved there too.

**How to use it.** `buttonLink({ page, button, row?, ticked?, hiddenFieldIds }, values)` gives `{ href }`, or `{ refused }` with the reason in words. `page`: the address of the page the button stands on. `button`: its revision in the release. `values`: by the ask's ID (`to`, `lines.0.item`), over ticked rows by the field, or `<record>.<field>` for one row. `hiddenFieldIds`: what is kept from the person (`withheldFieldIds` of the record), `[]` where nothing is; it must be given.
- It only fills. The address holds no step, yes, key or proof, and the gateway's `fill` can answer with the form, a refusal or "asks nothing", never with a review.
- Each value is checked as if typed; a name must be one the form offers this very person. Else it is left empty with one sentence, the same for a hidden record and for one that does not exist. A name the form does not ask is said without repeating it.
- Without the right: exactly the answer of a press.
- **One opening is one turn.** The link goes on (a redirect, nothing written) to the same address with a fresh mark (`fillTurn`); the form's key is made from the person, the address and the mark (`linkTurn`, `ask-fields.ts`), on a record and over ticked rows. The browser's Back finds that address, so the same key: "done already", with "Open the form anew". The mark is no proof; `buttonLink` never makes one.
- Never in an address, on a record or over ticked rows: an ask marked `private`, a type of ask that `MAY_STAND` says no to (a new type has to be put there by hand, or the types do not compile; no ask of today is `private`), a field in `hiddenFieldIds`. Fields marked confidential do not compile in this program at all.
- Over ticked rows the notice says that the link ticked them, and how many.
- At most 4,000 signs; longer is refused, and one that comes in longer fills nothing and says so.
- **A tightening:** an address with `start` went to the review for any button. Now it does so only for a button that the company put on a scan, with the one answer that scan gives; any other opens the form.
- **The assistant has no new tool.** Whoever gives it one calls `buttonLink`.

## Limits
- **A Task cannot be linked to filled in**: `buttonLink` says so. Opening a Task may put away an earlier refused one of the same person, so opening it is a change, and a link may change nothing.
- **A scan's own address (`start`, with its one answer) opens the review at once** and does not say that the answer came from an address; it still takes a yes. It has no turn: the browser's Back reads it out anew under a new key.
- Over ticked rows: a list of records. For a list whose rows come from an engine the address does not hold the row's turn; not proven. The engine's own question there (one of several) is not filled in by a link.
- No kind of ask is a file, or several choices in one box; the style holds for such a box, no button has one. Several choices are a group of lines.
- `general-blocks.test.ts` sees addresses read in the apps alone. `START` left its list, as it is now read in `packages/`; `fill` is not on it for the same reason. For the orchestrator: that gate could look there too.

- A value of a link for a line further down than the form draws is told as left empty by its number, without that line. Of a refusal by an engine, most still stand above the form only, as their engine does not say the ask.

## The read of the code: REVISE at c33b21755d, and what became of each point
1. **After the yes, Back opened the form again: cured.** The forms over ticked rows name the list's own address, and a post to an address with a button in it is read without the button. The list's search, archived rows and company stay. By clicks: after the yes, a changed row, a missing value and rows that are not there, "Back to ..." is the plain list. **The browser's own Back key**: cured without a script, on one record too (below).
2. **The rows were not said to be the link's: cured.** "The link ticked these 3 rows. Check that they are the ones you mean." Rows that are not there for this person: the sentence of a value left empty, no number; hidden, other company and nowhere read alike.
3. **`buttonLink` over ticked rows: cured.** One place judges both; the control `link-secret` breaks both. The button names no engine, so if several engines ask a question of that name, all must allow it.
4. Small points. Signs that show nothing: refused (also the one that colours some emoji). `problemAt`: with the engine's own sentence only. "* Required": only where something is. Marks: stay after Search, More lines, a refusal and Edit, by hidden fields believed for the mark alone; typed over, the mark goes. The review itself has none. `start`: under Limits. The first caller of `buttonLink` still has to give the true `hiddenFieldIds`. The boxes in each row still have no star.

## The last step: the Back key without a script (order ddbb514f4a; no reason was found against the redirect)
- **a. The marked address on another day:** "done already", and "Open the form anew" is the link without its mark. If some of the ticked rows were not done, it can be opened for those alone as well.
- **b. Another value under the same key:** Review, Search, More lines and yes all answer that it was done with what the form said then and that anything filled in since was not used.
- **c. Refused, or nothing done yet:** the same mark goes on.
- The review of ticked rows says that the link ticked them and how many; a row that is not there gets the one sentence, no number. The lines of script and the `<noscript>` warning are gone; the seven recorded pages are again as before them.
- The two acts that go on in parts ask nothing, so no link opens them. A scan's own address (`start`) that opens the review at once has no turn: Limits.
- Proof by clicks, with and without scripts, on a record and over ticked rows (4 tests): Back before the yes, a refusal, the yes, Back, a second tab at the yes and one with another value, another person, the bookmark, the link again. On the program before it all four are red. Over ticked rows the new sentence at the review stops them first; without it: "a form stands there again" without scripts, and with scripts Back lost a form that was not done yet. Control `link-one-turn`.
- **Run for this step, on the final program, each once and green:** `button-forms-clicks` 14; `button-link` 25 and six unit files beside it, 138 together; `kept-records`, `surface-assets`, `request-runtime-view-boundary` 23; `general-blocks`, `surface-data-binding`, `surface-grammar-conformance`, `surface-runtime-seam`, `test-reachability` 72; `section-blocks-s1`; `check:boundaries`; PostgreSQL: ticked-rows 6, ticked-rows-clicks 3, ticked-moves 4, payment-run 13, step-buttons-clicks 8, scan-starts-clicks 7. The three controls red as declared, restored. Types (both), lint and format of the changed files, `regen-shared --check`, `check-expected-red`. The other PostgreSQL files named below were not run again. Node 22.24.0.
- **Reds seen:** `button-forms-clicks`, my new test twice: it sent a link in an ordinary change, which is refused; then it opened the link for a record that already stood at its aim, which the form does not offer. The test was wrong, not the program. `check-expected-red` once, as the tree was not committed yet. `dependency-boundaries`: without the stand-in for Docker more tests fail and it ran over ten minutes, so I stopped it; with it the three "matrix ..." tests, as below.

## For the join
- **AI-BASE-1**: its button "Update the choices below" (`ask.decides`) goes into the `under` of `drawnAsk` in `step-button.ts`, not after the field; `optional` on a group needs nothing of the layout, but `problemOf` now gives `{ at, says }`. Its question (a): `buttonLink` is the way.
- **MAIL-1**: its type `secret` has to be `false` in `MAY_STAND` and `short`/`middle` in `widthOf`; both stop the type check until it is there.
- **SCAN-1** is in the base: its field and script are unchanged, its files run below. Shard 855 is provisional.

## Tests, on the final files unless said
- **Done when:** `test/postgres/button-forms-clicks.test.ts` (14): every kind of ask by clicks and keys at 390 px and 1280 px on the made-up button; then the running application, two made-up types: a link, its reading, review and yes; opened again nothing changes (records and receipts compared); hidden, unknown and other-company records; without the right; ticked rows.
- `test/unit/button-link.test.ts` 25. `step-buttons` 71. `learn-tour`, `document-send`, `ticked-button-customize` 29. Types (both projects), lint, format, `regen-shared --check`, `check-expected-red`: green.
- **Controls** (rights): `link-hidden-choice`, `link-secret`, `link-one-turn` (the act twice); all run here, red as declared, restored.
- **PostgreSQL files that open or fill such a form: 46 files green**, each once on the merged tree. After them came only style, the marks of a phone's lines and `leftAt`; `button-forms-clicks` and `company-moves-step` (lines) ran again after that.
- **Not run**: 42 files that only share a helper with these (bank-file batch-270-joined batch-271-opening batch-272-monthly batch-282-linked-together bill-approval bill-control-old-bills books-gaps-money books-gaps-month buying-orders-counting buying-orders-safety buying-orders clock-corrections document-email-reminders document-sends-carried job-gaps-276 ledger-file-button line-prices-buying link-later lot-expiry-arrival made-plan-clicks made-plan-edges made-plan-yard made-plan merge-running-time open-documents own-company-bills-again own-company-bills-match own-numbering-edges own-numbering-large own-numbering own-result-manager payment-run pick-sheet-booked pick-sheet-lots pick-sheet-units pick-sheet role-papers-email shop-stock-expiry shop-stock-pick shop-stock-ship time-rules-approved); GitHub's full run has them.

**After the read**, on the final program, each once: `button-forms-clicks` 11 by clicks; 12 unit files of the link, the buttons and the script, 186; `surface-assets`, `kept-records`, the page contract, `general-blocks`, `test-reachability`, 144; both controls red as declared, restored; types (both), lint, format, `regen-shared --check`, `check-expected-red`. PostgreSQL, green: ticked-rows, ticked-rows-clicks, ticked-moves, payment-run, open-documents, bill-approval, ready-to-check, buying-orders-safety, document-email-reminders, batch-271-opening, batch-272-monthly, bank-file, made-plan-edges, monthly-books-clicks, role-sends-email, board-held-money, step-buttons-clicks. On the code before the cures 10 of the unit tests and 4 of the steps by clicks are red. Node here was 22.24.0, not the pinned 22.22.2.

**Every red seen, and its cause**
- After the read: `payment-run`: my own change to the helper that reads a form did not know the form's new mark; cured, green. `step-buttons` (1): the form's reading has one part more; the test names it. `section-blocks-s1`: seven recorded pages hold the page's script, which has the new lines; written again, nothing else differs. `step-buttons-clicks`: its browser crashed when the machine ran out of memory beside other runs and a type check, which was killed too; alone green, 8. `button-forms-clicks`: this machine had no en_US locale at first.
- `step-buttons-clicks`: looked for the asks by the old mark `label.field`; the test now takes the new one. Green, 8. `owner-clicks-shop-stock`: its own limit of 600 s with three files beside it, before its first step; alone green, 6, in 376 s. `section-blocks-s1`: ten recorded pages, written again; they differ in the address of the style sheet alone.
- `general-blocks`: `START` left its list (Limits). `test-reachability`: the first shard number had a gap; cured.
- `dependency-boundaries` (three "matrix ..." tests) and `repository-hygiene` ("matrix lock and legacy-process waits"): "docker ps failed", this machine has no real Docker. Not mine; the orchestrator runs them.
- The PostgreSQL type project was red in the base (`scan-lines-kept-clicks.test.ts:401`); cured by the newer BATCH-286.

**Not proven:** a real phone, a screen reader, another browser than Chromium; the real sign-in; the look of each engine's own form (the drawing is one for all).

**Pictures**, invented data: branch `claude/button-forms-pictures`, folder `pictures/`: small and long form, review and ticked rows, before and after.

## Test it yourself
Open a record with a button that asks something. Press it: one ask under the other. Add `&fill=<the button's action ID>&ask:<ask>=<value>` to the page's address: the form opens filled in, and nothing is done.
