# BATCH-305 — faults of an approved step and a fixed choice, a program that acts within what an owner signed, words out of scans and photos

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-305`, on batch 304 at 9e6b1ac6fd (its pull request 403; its cures are taken in as they come). Integrator: no new feature. Critical: money, rights, companies apart, migrations, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list where workflows and apps ask, its buttons, "Find anything" and the files of any record (records of the pieces). The join adds no page, block, button, table or right.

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

Changed, each in the text that stands: `code_open` (one word more, `aloneRecords`), `program_did_read`, `program_unusual_read`, `program_ask_answerable`, `workflow_answerable`, `workflow_decline_proposal`, `standing_authority_list`, `standing_authority_only_ends`, `standing_work_leased`. All nine are of STANDING-YES-1 (0498); 0499 states no older function anew.

**The words of the rules change with it.** `AGENTS.md` (RULE ZERO, code in the sandbox), `CLAUDE.md`, plan 10.4 and ADR-0073 say now what you said on 30 December 2026: "Free, with limits. Companies tick what code does alone, money included, with amount limits." Before, they said that such code only proposes. It came with STANDING-YES-1 and its reads; the join changed no word of it.
**Waits for your yes, and is shut in the real sign-in until then:** `aloneRecords`, a program changes or makes a record by itself within what an owner signed.
**Your yes is given, but it is not opened here:** the reader of files, and with it the reading of scans and photos (board: `agreement-owner-yes-four-openings`, points 2 and 3). It opens with OPEN-FOUR-1.
**Live from the first day:** the four faults of REAL-FAULTS-1 are cured for everybody: an approved step that books in another currency, or that goes over a credit limit, can be pressed; a parts list can no longer come to contain itself by a line that is moved; a choice that is fixed once can go live.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| REAL-FAULTS-1 `9a0e3e0257` | `read-REAL-FAULTS-1-2` | none | none |
| STANDING-YES-1, slice 2 `6943f7c9ca` | `read-STANDING-YES-1-SLICE-2` | 0498 | none |
| FILE-SEARCH-2 `e446fc6acd` | `read-FILE-SEARCH-2-3` | 0499 (was 0498) | none |

## The join
- **Conflicts only in derived lists** (`package.json`, `ci.yml`, the lists of tests, the count of controls); both sides kept, then written by the scripts. No file of the program was in conflict. In the one program file that two pieces both changed, `module-runtime-interpreter.ts`, each kept its lines.
- **The picture of the database was made anew from all 499 migrations** and is, byte for byte, what git had joined: no function, right or trigger of 304 is lost.
- Only FILE-SEARCH-2's number moved: 0499 makes no table, so the guard against programs (`program_guard_tables`) need not be asked again behind it.

## Checked in the lane
IN WORK.

## Open, none a must of its read
Three small shoulds on the test of FILE-SEARCH-2 (`open-file-search-2-small`). REAL-FAULTS-1: where a worked formula leaves out the example of an edit, the other checks of that type are tried on a new record only (its record says so).

## Test it yourself
In the demo as owner: a type with a choice; in Customize make the choice "fixed once" and publish: it goes live, where it stopped before. The walks of the other two pieces stand in their records.
