# BATCH-305 — faults of an approved step and a fixed choice, a program that acts within what an owner signed, words out of scans and photos, openings by the owner's yes, a second company that takes goods in

Status: BUILT (first round; its read of the join is ACCEPT, the two pieces after it are read as a difference)
CI tier: pull request
Branch `packet/BATCH-305`, on batch 304 at bdd07f8bfd (its pull request 403, with its cures). Integrator: no new feature. Critical: money, rights, companies apart, migrations, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list where workflows and apps ask, its buttons, "Find anything" and the files of any record (records of the pieces). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
**Six new tables; no login reads or writes them. No new login, role, right, tick of a clock or night job.** 75 new functions; a login may call the twenty-three below, the others work inside.
| New | What it is |
|---|---|
| Tables `standing_yes_terms`, `standing_yes_days`, `standing_yes_sums`, `standing_yes_checked`, `standing_yes_asks`, `standing_stops` | What an owner signed beforehand for one program and one act; how many it did each day and their sum; what was looked at and how it ended; the stops. The login of outside apps can write to none of them. |
| `standing_yes_offer`, `_prepare`, `_list`, `_row`, `_told`, `_why`, `_askers`, `_stop_all` (the pages; `_list` also the lists) | What may be signed, writing it down, reading it, why something waits, and stopping all of a company's programs with one press. |
| `standing_yes_offered` (the sign-in service) | The words an owner signs, taken from the design and never from the page. |
| `standing_yes_claim`, `_identity`, `_waits` (the worker of workflows) | Takes one wish of a program in hand, as whom it is done, or lets it wait for a person. |
| `standing_yes_take`, `_count` (the pages' login) | Does that one act and counts it against the day, under one lock. |
| `file_pictures_take`, `_keep`, `_back`, `_no_program` (the reader of files alone) | The next file with unread pages; hands in their words; gives it back unread; says that this server has no program for it. |
| Five columns and an index on `file_text_reads`, a trigger with its function | Once the words of a file were read, its unread pages stand in line. |
| `file_missed`, `file_missed_on` (the pages); a sixth column, `missed`, with its index | Which files a search did not look into, and why; only of files this person may open now. |
| `company_set_up` (the login that writes records, which no person has) | Adds the stock settings that a company lacks, for a live company that this very press made or brought back; never changes a row. |
| `books_first_day`, `books_first_day_of` (the pages) | Three yes or no of one company: do its books have a first day, may this person set up the books, may they read the journal. Anybody with a role in a company can learn whether its books have a first day; no day, account or amount. |
| Two new things to sign in Decisions | A yes for a program, and letting the programs of a company go on after a stop. Neither is offered in the real sign-in. |
| Trigger `standing_ask_guard` on three tables of the history that every save writes | Holds what a program does to what was signed; any other save passes it by. |
| Two checks at the commit, `standing_yes_kept`, `standing_go_on_guard` | An act by a standing yes was counted, or all of it goes back; going on after a stop was signed. |
| Columns on `standing_robots` and `standing_authorities` | They may stand for one program now, without a schedule. |
| Tesseract 5.3.4 on the server, from Ubuntu's own packages | Reads printed words out of a picture, each in a closed room without network. Without it a scan stays "not read" and all else works. On GitHub it is installed in one job. |

Changed, each in the text that stands: `code_open` (one word more, `aloneRecords`), `program_did_read`, `program_unusual_read`, `program_ask_answerable`, `workflow_answerable`, `workflow_decline_proposal`, `standing_authority_list`, `standing_authority_only_ends`, `standing_work_leased`. All nine are of STANDING-YES-1 (0498); 0499, 0501, 0502 and 0504 state no older function anew. 0503 states what an owner may approve themselves (OWNER-WHEN-STUCK-1): `staff_release_target`, `staff_own_approval`, `staff_upgrade_made_by`. `staff_act_opened` (0500, OPEN-FOUR-1) knows three names more.

**The words of the rules change with it.** `AGENTS.md` (RULE ZERO, code in the sandbox), `CLAUDE.md`, plan 10.4 and ADR-0073 say now what you said on 30 December 2026: "Free, with limits. Companies tick what code does alone, money included, with amount limits." Before, they said that such code only proposes. It came with STANDING-YES-1 and its reads; the join changed no word of it.
**Waits for your yes, and is shut in the real sign-in until then:** `aloneRecords`, a program changes or makes a record by itself within what an owner signed.
**Opens by your yes of 31 December 2026** ("Yes, all four. Each opens once its part is finished, read and merged."; board: `agreement-owner-yes-four-openings`). Nothing opens with the new version by itself: the installer types a word for one customer, or sets up a service, with your yes named beside it (`docs/operations/staff-signin.md`).
1. The six ready parts (`declareEnginePart`), with the buttons they had on 31 December; a seventh part or a new button stays shut.
2. and 3. The reader of files (service `staff files`, two settings) and, where Tesseract is on that server and the service has its limits, of scans and photos too (`docs/operations/read-pictures.md`). Because both pieces stand in one tree now, **one service does both**. Where a company's assistant searches, the few words around a hit go to its AI provider; the line above the chat says so.
4. "Fit in", "Book the new times" and "Plan a day" (`fitIn`, `bookNewTimes`, `planDay`), each by itself. The right "Change times of (a set)" is in no role until the company ticks it.
What the trip buttons stand on (work plans at a place, opening times) cannot be made in the real sign-in yet. That it may open is decided (`agreement-desk-decides-openings`, point 3); it is not built.
**Opens at once, for everybody, with this version:** a second company can take goods in as soon as it is made; a company that is there already, at the next start (COMPANY-2, part 1). It takes over the stock rules of the first company, but never stock below zero. The worst it could do: a company that was kept without stock only because nobody had set it up has stock now. One refusal is new: a company whose stock cannot be prepared is not made, and the page says so. Nobody gains or loses a right, and no money or stock moves. It rests on your words of 31 December, 18:32Z, as the desk wrote them down: "stop asking me stuff like this just go with it yourself" (board: `agreement-desk-decides-openings`, point 4). It is the last merge of its own, so the program can be taken back alone; a database that ran 0502 keeps it and the rows it wrote.
**Opens at once, by your own words of 31 December** ("Owner, when stuck. The owner may approve, but only if nobody without own changes can."): where everybody who can approve a new version of ours made changes that it carries, the owner may approve it, and reads that nobody else has checked it (OWNER-WHEN-STUCK-1). Never a design of the company, and whoever cannot be told to have made a part counts as somebody who can check.
**Live from the first day:** a company without a first day of its books reads nothing of books, accounts or journals at issue, payment, credit and void; with books, only who may read the journal sees the table of accounts at Issue (BOOKS-WORDS-1). the four faults of REAL-FAULTS-1 are cured for everybody: an approved step that books in another currency, or that goes over a credit limit, can be pressed; a parts list can no longer come to contain itself by a line that is moved; a choice that is fixed once can go live. And a search says which files it did not look into (FILE-SEARCH-3): where nobody reads files yet, one sentence says so.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| REAL-FAULTS-1 `9a0e3e0257` | `read-REAL-FAULTS-1-2` | none | none |
| STANDING-YES-1, slice 2 `6943f7c9ca` | `read-STANDING-YES-1-SLICE-2` | 0498 | none |
| FILE-SEARCH-2 `e446fc6acd` | `read-FILE-SEARCH-2-3` | 0499 (was 0498) | none |
| OPEN-FOUR-1 `da87e45eef`, then `ed13132c08` | `read-OPEN-FOUR-1-1`, `-2` | 0500 (was 0498) | none |
| FILE-SEARCH-3 `0982146b3b` | `read-FILE-SEARCH-3-2` | 0501 (was 0499) | none |
| COMPANY-2, part 1 `1e0b748e6f` | `read-COMPANY-2-3` | 0502 (was 0472) | none |
| OWNER-WHEN-STUCK-1 `79fb349d01` | `read-OWNER-WHEN-STUCK-1-2` | 0503 (was 0498) | none |
| BOOKS-WORDS-1 `b54c3ed8ad` | `read-BOOKS-WORDS-1` | 0504 (was 0498) | none |

## The join
- **Conflicts only in derived lists** (`package.json`, `ci.yml`, the lists of tests, the count of controls); both sides kept, then written by the scripts. One place of the program was in conflict: `setArchiveState`. A record that comes back from the archive is asked for its own code, then for its place in a tree (RECORD-TREE-6), and last a company is set up (COMPANY-2), as the read of that piece had pressed it. Three program files were changed by two pieces each without a conflict, and both sides stand: `module-runtime-interpreter.ts`, `record-changes-read.ts` (whose yes an act stood on, and reading on the connection of the press) and `file-text-work.ts` (reading pictures, and a service of the real sign-in).
- **A program cannot make a company by itself:** the type is on the closed list of 0498 (`standing_act_never`), so what COMPANY-2 sets up never follows from a standing yes.
- **The picture of the database was made anew from all 504 migrations** and is, byte for byte, what git had joined: no function, right or trigger of 304 is lost.
- Six numbers moved: 0499 to 0504 make no table, so the guard against programs (`program_guard_tables`) need not be asked again behind them.
- **`staff-file-reader` was red in the joined tree:** it lists what the reader's login may call, and FILE-SEARCH-2 brought four functions more. It names them now, and holds that a service without limits says once why it reads no picture.
- A comment of the gateway used a word it may not (`semantic-gateways`), cured.
- `books-hands-walk` counts the acts by who does them: 15, 118, 68 here (304: 15, 115, 68). The three more of STANDING-YES-1 are a person's alone.

## Checked in the lane
On this machine, each alone, 0 failed unless said:
- Both type checks, eslint and prettier on what changed, `regen-shared --check`, 10,334 controls that find their text once, the picture of the database (502 migrations, 905 database shards).
- On the first four pieces: compiler, integration (without the pictures: Tesseract is not on this machine), contracts, agent, all architecture files. Red for want of a real Docker or of an account that is not root: three of `dependency-boundaries`, one of `repository-hygiene`, 8 and 20 of `test-lock-observability`.
- PostgreSQL: on the tree of its piece, `fixed-once-live`, `structure`, `structure-followed`, `currency-said`, `approved-linked-step`, `standing-authority`, `standing-yes`, `-walls`, `-kept`, `-judge`, `-clicks`, `-clicks-more`, `program-door`, `program-app-told`, `workflow-told-doors`, `workflow-prepared-acts`, `-books`, `-stock`, `migrations`, `erasing-columns`, `file-search`, `find-anything`, `search-places`, `file-off`, `document-attachments`, `staff-file-reader`, `staff-trip-buttons`, `staff-engine-part`, `staff-open-kinds`, `staff-calendar-set`, `closed-parts-in-sets`, `change-link-button`, `change-history-later`, `link-later`, `link-start`, `choice-memory`, `-rights`, `place-plan-fit`, `record-tree-page`, `company-set-up`, `-together`, `-check`.
- The early check on GitHub (6c331225cd, the first four pieces) had not answered when this was written.
- **Not run here:** the unit suites whole, `language-conformance-ledger`, a browser by clicks. **`file-pictures` with the real program has never run on GitHub:** look there first.

## Open, none a must of its read
The shoulds of the pieces stand on the board (`open-file-search-2-small`). REAL-FAULTS-1: where a worked formula leaves out the example of an edit, the other checks of that type are tried on a new record only (its record says so).

## Test it yourself
In the demo as owner: a type with a choice; in Customize make the choice "fixed once" and publish: it goes live, where it stopped before. As owner make a second company and take ten pieces in for it in the same minute. The walks of the other pieces stand in their records.
