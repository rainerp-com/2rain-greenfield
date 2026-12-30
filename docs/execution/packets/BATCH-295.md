# BATCH-295 — the books, first part: they come in parts, nobody types a code, a list holds back the close, other ways of wear, hour rates by any field, hidden costs stay hidden

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-295` from `packet/BATCH-293` at 06f115299b (batches 291, 292 and the assistant's long runs). Integrator lane: no new feature. Critical: money, rights, the close. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens blocks that stand (its record); the join adds none: the form of a button learned to say what is still open.

## For the owner: everything new, checked against the picture of the database
**No new login, no right on a table for any login, no new tick, no new clock.** Five functions the pages' own login may call, five tables no login reaches, three columns, 30 inner functions nobody can call.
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
| BOOKS-PARTS-1 `47254d6ee0` | none | 313 | The trap of MENU-COUNT-1: below. The first words of the stock accounts follow FIRST-STOCK-1. |
| BOOKS-EASE-1 `dcf22ad80c` | 0426 | 312 | One form for a button: ours keeps the new record beside a question, what is private and links; its lists, letters and ticked rows are in it. |
| CLOSE-LIST-1 `d1b81b90e3` | 0427 | 314 | The close is a button now: below. |
| WEAR-1 `8be8feed12` | 0428 | none | Its button is an act of the part "Fixed assets". |
| COST-RATE-1 `1f3ca4191d` | 0429 | 313 | Lists alone; no migration since states one of its functions. |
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
- **Where two change a cost on one job,** by hand: 2 h at 40.00, 1 h at 25.00 and 345.00 bought are a cart of 450.00; own equipment, falling 60 percent over 24 months: 12 x 22.50 and 12 x 15.00. A rate put right later moves neither (`batch-295-cost-on-one-job`).
- **The assistant's first call** was 89 bytes over its limit of 16,384 bytes with the first of the two new kinds; four older purposes say it shorter: 68 bytes left.
- **`pickedOne`:** every caller that saves an answer takes it (form of a button, field of a record, Customize); 290 to 293 brought none. **Not here:** `account-naming-columns.ts` and `ledger_account_used` stand in BOOKS-START-1 alone, so that trap waits for it.

### Functions that two pieces state in full
None: the 18 migrations 0408 to 0425 state none of the 17 functions said anew here, and the four pieces none of one another's.
