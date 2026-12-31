# BATCH-305 — faults of an approved step and a fixed choice, a program that acts within what an owner signed, words out of scans and photos, three openings by the owner's yes

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-305`, on batch 304 at 9f0562da24 (its pull request 403; its cures are taken in as they come). Integrator: no new feature. Critical: money, rights, companies apart, migrations, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list where workflows and apps ask, its buttons, "Find anything" and the files of any record (records of the pieces). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
**Six new tables; no login reads or writes them. No new login, role, right, tick of a clock or night job.** 63 new functions; a login may call the eighteen below, the others work inside.
| New | What it is |
|---|---|
| Tables `standing_yes_terms`, `standing_yes_days`, `standing_yes_sums`, `standing_yes_checked`, `standing_yes_asks`, `standing_stops` | What an owner signed beforehand for one program and one act; how many it did each day and their sum; what was looked at and how it ended; the stops. The login of outside apps can write to none of them. |
| `standing_yes_offer`, `_prepare`, `_list`, `_row`, `_told`, `_why`, `_askers`, `_stop_all` (the pages; `_list` also the lists) | What may be signed, writing it down, reading it, why something waits, and stopping all of a company's programs with one press. |
| `standing_yes_offered` (the sign-in service) | The words an owner signs, taken from the design and never from the page. |
| `standing_yes_claim`, `_identity`, `_waits` (the worker of workflows) | Takes one wish of a program in hand, as whom it is done, or lets it wait for a person. |
| `standing_yes_take`, `_count` (the pages' login) | Does that one act and counts it against the day, under one lock. |
| `file_pictures_take`, `_keep`, `_back`, `_no_program` (the reader of files alone) | The next file with unread pages; hands in their words; gives it back unread; says that this server has no program for it. |
| Five columns and an index on `file_text_reads`, a trigger with its function | Once the words of a file were read, its unread pages stand in line. |
| Tesseract 5.3.4 on the server, from Ubuntu's own packages | Reads printed words out of a picture, each in a closed room without network. Without it a scan stays "not read" and all else works. On GitHub it is installed in one job. |

Changed, each in the text that stands: `code_open` (one word more, `aloneRecords`), `program_did_read`, `program_unusual_read`, `program_ask_answerable`, `workflow_answerable`, `workflow_decline_proposal`, `standing_authority_list`, `standing_authority_only_ends`, `standing_work_leased`. All nine are of STANDING-YES-1 (0498); 0499 states no older function anew. `staff_act_opened` (0500, OPEN-FOUR-1) knows three names more.

**The words of the rules change with it.** `AGENTS.md` (RULE ZERO, code in the sandbox), `CLAUDE.md`, plan 10.4 and ADR-0073 say now what you said on 30 December 2026: "Free, with limits. Companies tick what code does alone, money included, with amount limits." Before, they said that such code only proposes. It came with STANDING-YES-1 and its reads; the join changed no word of it.
**Waits for your yes, and is shut in the real sign-in until then:** `aloneRecords`, a program changes or makes a record by itself within what an owner signed.
**Opens by your yes of 31 December 2026** ("Yes, all four. Each opens once its part is finished, read and merged."; board: `agreement-owner-yes-four-openings`). Nothing opens with the new version by itself: the installer types a word for one customer, or sets up a service, with your yes named beside it (`docs/operations/staff-signin.md`).
1. The six ready parts (`declareEnginePart`), with the buttons they had on 31 December; a seventh part or a new button stays shut.
2. and 3. The reader of files (service `staff files`, two settings) and, where Tesseract is on that server and the service has its limits, of scans and photos too (`docs/operations/read-pictures.md`). Because both pieces stand in one tree now, **one service does both**. Where a company's assistant searches, the few words around a hit go to its AI provider; the line above the chat says so.
4. "Fit in", "Book the new times" and "Plan a day" (`fitIn`, `bookNewTimes`, `planDay`), each by itself. The right "Change times of (a set)" is in no role until the company ticks it.
**Your next question** (board: `owner-trips-what-they-stand-on`): what the trip buttons stand on cannot be made in the real sign-in yet.
**Live from the first day:** the four faults of REAL-FAULTS-1 are cured for everybody: an approved step that books in another currency, or that goes over a credit limit, can be pressed; a parts list can no longer come to contain itself by a line that is moved; a choice that is fixed once can go live.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| REAL-FAULTS-1 `9a0e3e0257` | `read-REAL-FAULTS-1-2` | none | none |
| STANDING-YES-1, slice 2 `6943f7c9ca` | `read-STANDING-YES-1-SLICE-2` | 0498 | none |
| FILE-SEARCH-2 `e446fc6acd` | `read-FILE-SEARCH-2-3` | 0499 (was 0498) | none |
| OPEN-FOUR-1 `da87e45eef` | `read-OPEN-FOUR-1-1` | 0500 (was 0498) | none |

## The join
- **Conflicts only in derived lists** (`package.json`, `ci.yml`, the lists of tests, the count of controls); both sides kept, then written by the scripts. No file of the program was in conflict. In the one program file that two pieces both changed, `module-runtime-interpreter.ts`, each kept its lines.
- **The picture of the database was made anew from all 500 migrations** and is, byte for byte, what git had joined: no function, right or trigger of 304 is lost.
- The numbers of FILE-SEARCH-2 and OPEN-FOUR-1 moved: 0499 and 0500 make no table, so the guard against programs (`program_guard_tables`) need not be asked again behind it.

- **`record-changes-read.ts` was changed by two pieces:** STANDING-YES-1 tells there whose yes an act stood on, OPEN-FOUR-1 reads there on the connection of the press. Both lines stand.
- OPEN-FOUR-1's commit after its read (`c4fdd199fb`, what is suggested from a link is read inside the press) changes the program and is not in here until it is read.
- A comment of the gateway used a word it may not (`semantic-gateways`), cured.

## Checked in the lane
IN WORK.

## Open, none a must of its read
Three small shoulds on the test of FILE-SEARCH-2 (`open-file-search-2-small`). REAL-FAULTS-1: where a worked formula leaves out the example of an edit, the other checks of that type are tried on a new record only (its record says so).

## Test it yourself
In the demo as owner: a type with a choice; in Customize make the choice "fixed once" and publish: it goes live, where it stopped before. The walks of the other two pieces stand in their records.
