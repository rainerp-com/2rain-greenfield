# BATCH-295 — the books, first part: they come in parts, nobody types a code, a list holds back the close, other ways of wear, hour rates by any field, hidden costs stay hidden

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-295` from `packet/BATCH-293` at 06f115299b. **It holds batch 294, the bank, at 104916b210 (after `JOINED BATCH-294`; the last note names that commit), and with it batch 293 whole and main at b8ffbb94cf.** Integrator lane: no new feature. Critical: money, rights, the close. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens blocks that stand (its record); the join adds none: the form of a button learned to say what is still open.

## For the owner: everything new, checked against the picture of the database
Beside batch 294, whose own table stands in `BATCH-294.md`: **no new login, no right on a table for any login, no new tick, no new clock.** Five functions the pages' own login may call, five tables no login reaches, three columns, 30 inner functions nobody can call.
| New | What it is, in plain words |
|---|---|
| `ledger_account_list` | Reads number, name, kind and in use of a company's accounts, for who may read its journals. |
| `ledger_intercompany_steps` | Reads the open steps between two own companies, for who may post them in both. |
| `ledger_bought_things` | Reads what was bought and is not in use yet, for who may read the journals and choose such things. |
| `ready_before_keep` | Keeps what a press was asked and the reason of who went past an open list. |
| `ready_before_past` | Reads those reasons for the list "Gone past", in one company, for the types the reader may list. |
| Tables of the close | `ready_before_answers`: what was asked and why somebody went past; never changed or deleted. `ready_before_boundaries`: which press closes what. |
| Tables of wear | `wear_ways`: the ways there are. `fixed_asset_wear_changes`: a later way of one asset. `fixed_asset_wear_choices`: the way of an account. |
| Columns | An asset has a rate and the months of its half year; hours in the books keep the rate they were put there with, shown to nobody. |
| One more check at the end of a close | The database refuses a close whose lists were not asked. Without a list before the close it works as before. |
| Said anew, 17 functions | The register of assets and own equipment work out wear by its way. A pay rate that is as close as another is refused; the list of rates tells less. |

**To hear:** who may set up assets can now also change the coming wear of one in use (booked months stay). A kept paper that prints an amount hidden from somebody opens for them only with the tick for papers. Who may read a company's journals sees its accounts by number and name in forms.
**Stays closed in the real sign-in:** `declareEnginePart` and `declareReadyBefore` (`STAFF_KINDS_AFTER_OWN_REVIEW`) and every button of an engine, "Choose how equipment wears" with them. **So until the first one is opened a NEW company there cannot set up books, and a company of before gets no new version and can change nothing in Customize** (BOOKS-PARTS-1, for the owner).

## The pieces, each a merge commit of its own, at the commit the brief names
| Piece | Migration | Reader | Meeting it, by meaning |
|---|---|---|---|
| BOOKS-PARTS-1 `47254d6ee0` | none | pages 314 | The trap of MENU-COUNT-1: below. The first words of the stock accounts follow FIRST-STOCK-1. |
| BOOKS-EASE-1 `dcf22ad80c` | 0434 | pages 315 | One form for a button: ours keeps the new record beside a question, what is private and links; its lists, letters and ticked rows are in it. |
| CLOSE-LIST-1 `d1b81b90e3` | 0435 | operations 318 | The close is a button now: below. |
| WEAR-1 `8be8feed12` | 0436 | none | Its button is an act of the part "Fixed assets". |
| COST-RATE-1 `1f3ca4191d` | 0437 | operations 317 | Lists alone; no migration since states one of its functions. |
| COST-LATER-1 `c153c53c8f` | none | none | The walk over older releases is one for "Show outside" (291) and for hidden costs. |

## What git joined and was not right
- **Nobody could close the books past an open list.** CLOSE-LIST-1 asks for the reason on the page of a Task; BOOKS-PARTS-1 made the close a button. The form of a button now shows each open list before any yes, takes the reason, and the yes is to it: another row meanwhile is refused and nothing is closed (`ready-before-clicks`, in Chromium; control `b295-button-waits-before-its-yes`). It holds for all 24 acts of the books.
- **A number in the menu would have vanished without a word** with the part it counts. It stands only beside what is placed, and the part is not taken off while a number leans on it (`declare-menu-count-customize`; control `b295-number-leans-on-placed-part`). A step or list of a part that is not placed is not offered for "ready before" either.
- **An amount could have come to light again.** Of older releases COST-LATER-1 reads those that may have copied one; "what is likely to come" (batch 293) copies too and was not on its list. Its own test found it.
- **A question whose list a person may not see was skipped** by a rule of batch 293 (nothing to ask: straight to the review). Such a question is said, and nothing goes on by itself (`ask-from-list`).
- **What others hang on had two buttons** that do the same ("Update the choices below", "Show what goes with it"); there is one.
- **"Only the accounts, no stock action yet"** (batch 290) is offered by the button, with what cannot be undone before the yes (`first-stock`, a new case). `stock-difference.ts` says the button by its name.
- **Tests of batches 290 to 293 ran on a company without books**: `withBooks` gives them one, and `withMonthlyBooks` takes the assistant and another design by name.
- **A full page:** with the wear button the parts need 25 of 32 places, so a company of before with eight buttons of its own there takes one off first (nine before).
- **Doors:** the two statements that came with SETS-1 and FIRST-STOCK-1 move no stage; an act in a large change asks at its own press and is left out with the words.
- **Where two change a cost on one job,** by hand: 2 h at 40.00, 1 h at 25.00 and 345.00 bought are a cart of 450.00; own equipment, falling 60 percent over 24 months: 12 x 22.50 and 12 x 15.00. A rate put right later moves neither, and after a year it goes back to stock at 180.00 (`batch-295-cost-on-one-job`; its rates are put straight into the table, their own door is tested in `cost-rate`).
- **The assistant's first call** was 89 bytes over its limit of 16,384 bytes with the first of the two new kinds; six older purposes say it shorter, two of them in 294: 16,307 bytes with everything in, 77 left.
- **`pickedOne`:** every caller that saves an answer takes it (form of a button, field of a record, Customize); 290 to 293 brought none. **Not here:** `account-naming-columns.ts` and `ledger_account_used` stand in BOOKS-START-1 alone, so that trap waits for it.

## With the bank (batch 294)
- **Thrown away without a word:** 294 says, before an unfinished statement is discarded, which later files left its typed lines out. It says so on the page of a Task; BOOKS-PARTS-1 made that a button, and git saw no conflict. The button says it now (`bank-lines-pages`; control `b295-discard-names-the-later-files`). Nothing else of the bank's Tasks changed there. "Take these matches back" names every entry of a match of several.
- **Rows to tick were built twice.** They have one form and one reader; the bank's matching stands in the table with its sum below. A file and a key keep their own asks, in the form that shows open lists.
- **`bank_source_not_matched`** can hold back the close, so it still says that it tells all or refuses.
- **Hidden costs:** what 294 remembers goes into the same field it was chosen in, and "a field that was changed" never reads the value. Neither carries a hidden amount to another field, so neither is in `WRITING_KINDS`.
- **294's buttons are not in the part "Bank"**; a company adds them one by one, as in 294. In the part, "Bring in a statement" would stand at hand: for the owner, it needs 3 to 4 of the 7 places left.

### Functions that two pieces state in full
None: 0408 to 0433 state none of the 17 functions said anew here, and the four pieces none of one another's. `staff_member_closed_part` and `staff_part_waits` have their last text in 0432.

## From the read of the join (ACCEPT at 3d2bd0e1d5, no musts)
1. A full page is reader 314 and a question picked from a list 315; the higher one is answered (`step-buttons`).
2. What a part shows is offered for no first page or own page while the part is away, and the pages that lose something are named before it goes (`declare-engine-part-customize`).
3. The way back to stock: above. 4. The record: here. `labour_rate_about` is dropped; nothing calls it.

## Checked in the lane (no run on GitHub)
- **On the last tree of the code:** both type checks; the build with its declarations; eslint and prettier on what the join changed; `regen-shared --check`, packed shards, `check-expected-red.sh` (9,203 entries), boundaries, document names, shipped release, demo, lineage; `surface-runtime-contract`. The database picture was made anew with the bank: beside batch 294 it is the table above and nothing else.
- **The type check of the tests needs 5.31 GB**, more than the 5.24 it had: `ci.yml` gives it 6 GB, as the note ordered.
- **PostgreSQL, green on the tree each ran on, not all on the last:** 37 files, more than the 25 of the rules, for the bank came in last: books and their parts (9), wear, hour rates and hidden costs (6), the close (2), the bank (9), numbers in the menu (2), and `first-stock`, `finish-cost-opening`, `outside-visitor`, `pay-file`, `source-rights-everywhere`, `source-own-records`, `migrations`, with the page budget and `own-pages-speed`.
- **Unit and architecture:** 95 files of what the pieces and the bank changed. `customization-upgrade` is too long for this machine beside others: its cases of what is new here and 78 in all ran green, none red.
- **Preflight**, before the bank came in, ended red for this machine only: its type step was stopped for memory (green alone, above), `records` asks for history this copy lacked (green once fetched), one architecture test does not end here. It found two lists of buttons and of yeses that lacked ours; cured.
- **Controls red here and restored:** the three of `BATCH-295.expected-red.json`, the first two before the bank came in.
- **Cured on the way, older than this join:** the last case of `menu-count` never ended (batch 293: a run without its page is waited for at the close, and the test's own model never answered).
- **Not run here; GitHub answers them:** the whole suites, and the pieces' own controls whose lines did not move. One test of `repository-hygiene` needs Docker.

## Test it yourself
The walks stand under this heading in `WEAR-1.md`, `COST-RATE-1.md` and `CLOSE-LIST-1.md`. For the join, in the demo as owner: in Customize add the part "Books" to the page of a company; make a list of open work hold back the close; press "Close a month" there: the open rows stand before any yes, and with a reason you go past them. Take the part off again: a page of yours that shows something of it is named first.

## Next
One read of what came after 3d2bd0e1d5: the merge of the bank and its cures. The pieces and the join before it are accepted. For that read: `control`, `tickedRows` and `readStepSubmission` in `step-button.ts`; `one` (the value of a question) and `wrongAnswer` in `step-engines.ts`; `reviews` in `company-act-step.ts`; `pagesThatLose` in `declare-engine-part.ts`. **The numbers** 0440 and on, as the brief had them, are not possible: migrations have no gap. It lands only after the owner's own yes.
