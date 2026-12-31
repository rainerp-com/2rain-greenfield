# BATCH-306 — the owner approves when stuck, no word of books without books, a signed answer that is recorded, older papers that enter the books whole

Status: IN PROGRESS (more accepted pieces may come; the gates below say what ran)
CI tier: pull request
Branch `packet/BATCH-306`, on batch 305 at d2b7d34e66 (pull request 404, with 304 inside), by way of `packet/BATCH-305-next`. Integrator: no new feature. Critical: money, rights, who may approve, migrations, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The join adds no page, block, button, table or right. Signing, approving and the words of refusals are the platform; ADOPT-1 is two functions of the kernel with no page (records of the pieces).

## For the owner: everything new, checked against the picture of the database
**One new table; no login reads or writes it. No new login, role, right, tick of a clock or night job.** 20 new functions, one gone. A login may call the six below, the others work inside.
| New | What it is |
|---|---|
| Table `open_item_adopt_yeses` | One yes of one person for an exact list of older papers. It ends after a day; no row changes. |
| `open_item_adopt_agree`, `open_item_adopt_group` (the pages) | Keep that yes, and bring one group of it into the books. Both ask in the database for the right to set up the books and to issue each kind of paper. **No page, button, assistant or program leads to them yet.** |
| `books_first_day`, `books_first_day_of` (the pages) | Three yes or no of one company: do its books have a first day, may this person set up the books, may they read the journal. Anybody with a role in a company can learn whether its books have a first day; no day, account or amount. |
| `staff_reviewed_rows` (the login that records approvals, no other) | Reads the saved change, or the new version with the changes it carries, of one review. It takes the place of `staff_reviewed_change_assisted`, which is gone. |
| `staff_refuse_approval` (the same login) | Writes "not recorded, and why". It can only say no; a yes that has its receipt keeps it. |
| Column `reviewed_counted` on `release_activation_preparations` | What was counted for the words of a review. |
| Column `adopts` on `ledger_entry_plans`; two checks at the commit, `open_item_carried_with_its_money`, `ledger_adopts_complete` | The older papers a transaction said it will bring in: all of them, whole, with the papers that hold their money, or none. Old bills brought in from a list pass the first one too (7 ms a bill). |

Changed: `staff_release_target`, `staff_own_approval`, `staff_upgrade_made_by` (0503, whole); `staff_storage_plan_waits` (0505, whole, one condition more); `ledger_entry_planned`, `open_item_verify_post`, `open_item_grant_receipt` (0506, one place each in the text that stands), `open_item_carry_in` (0506, loses `adopt`, which no door ever led to). No function is stated by two of the pieces.

**Opens at once, by your own words of 31 December** ("Owner, when stuck. The owner may approve, but only if nobody without own changes can."): where everybody who can approve a new version of ours made changes that it carries, the owner may approve it, and reads that nobody else has checked it (OWNER-WHEN-STUCK-1). Never a design of the company, and whoever cannot be told to have made a part counts as somebody who can check.
The worst it could do: a version goes live that only its makers looked at. If the terms change between reading and recording, it is refused, and the person is not told why until ROAD-SIGNED-1 (`reviewed decision changed` is still tried again, not written as refused).
**Live from the first day:**
- A company without a first day of its books reads nothing of books, accounts or journals at issue, payment, credit and void; with books, only who may read the journal sees the table of accounts at Issue (BOOKS-WORDS-1). Not yet so in one place, words only: a step that books by a rule, in a company that never touched the books beside others that have a first day (board: `books-words-company-never-seen`).
- A yes that brings back what was typed before is recorded; until now the person read "Confirmed" and nothing happened. A yes that is refused for good says so by itself, with the reason (ANSWERS-SIGNED-1).
- Where a company took a change with a new field back before it had staff accounts, its next change with a new field can be put up for a review.
**Stays shut:** answering a new version of ours in the real sign-in (the desk decided it opens only when ROAD-SIGNED-1 is on main too; today there is no page to answer on there), and bringing older papers in (slice 1 of 5, nothing to press). An older paper with sales tax in it is refused until an accountant has said how it comes in.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| OWNER-WHEN-STUCK-1 `79fb349d01` | `read-OWNER-WHEN-STUCK-1-2` | 0503 (was 0498) | none |
| BOOKS-WORDS-1 `b54c3ed8ad` | `read-BOOKS-WORDS-1` | 0504 (was 0498) | none |
| FILE-SEARCH-3 `fe9f782c2f`, its record alone | `read-FILE-SEARCH-3-2` | none | none |
| ANSWERS-SIGNED-1 `63154e2bc6` | `read-ANSWERS-SIGNED-1-2` | 0505 (was 0498) | none |
| ADOPT-1, slice 1 `bdef2f2612` | `read-ADOPT-1-S1-A`, `-B` | 0506 (was 0498) | none |

## The join
- **Conflicts only in derived lists** (`package.json`, `ci.yml`, `run-matrix.sh`, the counts of controls and tables) and in one paragraph of `staff-signin.md`, where both sentences stand.
- **OWNER-WHEN-STUCK-1 meets ANSWERS-SIGNED-1** in `staff-decisions.ts` and `staff-identity-http.ts`, in different lines. An owner who approves when stuck goes the same way through the verifier, which makes the whole text again; whoever answered a new version counts as one who made a part of it (`staff_upgrade_maker`). `staff-owner-answers` stopped before the verifier; it now goes on until the approval of an answered version is recorded, by an owner when stuck.
- One control of STORAGE-ON-1 (`upgrade-blocks-while-it-can-run`) changed the text of 0223, which 0505 states anew: it changes 0505 now. The six tables of the standing yes (305) have their answer to a merge of records in `merge-points-at`.
- **0506 makes a table and asks `program_guard_tables` behind it;** no later migration makes one.
- The picture of the database was made anew from all 506 migrations and is, byte for byte, what git had joined.

## Checked in the lane
GATES-HERE
