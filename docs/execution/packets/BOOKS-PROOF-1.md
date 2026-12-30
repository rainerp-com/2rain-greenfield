# BOOKS-PROOF-1: every answer and act of the assistant shows how

Status: CODE FINAL
CI tier: pull request

Base: packet/AI-JOIN-1 at c6267798e0, merged again at f97f08017a, on BOOKS-ASK-1. The design read and its five musts are on `claude/review-BOOKS-ASK-1-design`; each is built. The code read (`claude/review-BOOKS-ASK-1-code`, at efa0ccd73f) had two musts; both are cured, and its first should with them.

**A company adds this by** placing "What the assistant did and answered" or "What the assistant read, then and now" in Customize: a list, or a part of any record's page. **It sees then** each act and answer with its proof, and one press that takes an act back where its step can be. **Without it** there is no list, part or button; the proof is kept all the same.

**RULE ZERO.** Which blocks make this, and can a company build the same? Two sources of the shared catalogue, in the lists and parts there are, and one entry of the step catalogue behind the button of a row. No new block, page or kind of change. No engine knows of the trail, and the trail knows no type.

## For the owner: everything new, before anything lands
| What | In plain words |
|---|---|
| `agent_trail` (new table, 0413) | One row for each answer that read something and for each act: who asked, which company and chat, which record and step, under whose yes and which limits. |
| `agent_trail_contents` (new table) | What was looked up, with the values as the assistant was given them, and the old values of an act. Never the person's own sentence. |
| `agent_trail_ties` (new table) | Which change of the records a proof belongs to. |
| `agent_trail_write` (new function) | Writes a proof down. For the pages' login only, as the person signed in, in a company they work in. |
| `agent_trail_rows`, `agent_trail_contents_of` (new functions) | Read them. The first gives a person their own answers, and acts on types they may read; the program then asks for each record and value. For the pages' login only. |
| `agent_trail_rows` **changed after the code read** (0413) | It also takes the IDs of the proofs that are asked for (`proofs`), and then gives those alone, however old they are. Same rights, same login. Before, it gave only the newest rows, and an old act was told as “Nothing was changed”. |
| `agent_trail_person` (new, inside) | Who is asking: a signed-in person, or an AI employee under the authority it was issued. A run with nobody present is refused. |
| `trail_kept`, `trail_stays` (new guards, function `agent_trail_kept`) | Nobody changes or deletes a proof, not the owner of the database either. Contents can be emptied, once. The guard there is against a robot as a person (`standing_never_a_person`) stands on `agent_trail` too. |
| `agent_trail_tie` (new guard on `semantic_operation_receipts`) | **It stands on every write there is.** It does nothing for a person's press. For the assistant's it ties the act to its proof in the same transaction. A proof that is not there stops the act. |
| `agent_trail_emptied` (new guard on `agent_run_contents`) | Who erases the words of a chat also empties what its answers read. |
| `ledger_source_lines` (changed function, 0412) | From BOOKS-ASK-1, whose page tells it. |
| New rights, roles, table grants | None. |

**What stays when a chat is erased:** the proof of an act, with what it rested on. Of an answer without an act stays that it was given and when, not what was in it.
**How long:** for ever, until a company says otherwise. The setting for that waits.
**In the real sign-in** the same guards and functions hold. Kept chats are closed there today, so a proof names no chat and there is nothing to erase it by.

## What was built, by must
- **M1.** The proof is written first, under the key of the act; the guard ties the two. The session, the only door of the assistant, refuses to act when it cannot write. An act that comes to the gateway in the assistant's name by another way, and names no proof, gets a row that says "Its proof was not written down". One job has one proof; its records stand in the job's own list.
- **M2.** The values are kept as given, records with their version beside them. A value the list of changes blacks out reads "Not kept". No design may hold such a field yet, so that has a test without a database only.
- **M3.** An act shows only where its very record opens today; an answer only to who asked. A figure is told to who may read all it rests on, a value to who reads it on that record. A report that groups by a linked record which is kept from somebody is not theirs whole. The proof keeps what a figure was worked out from (the list or source, its fields, links and lists); where the report no longer reads all of that, only whoever asked is told the old figure. Of the rest one column says "Not shown to you", its other places are empty, and the list says that it is a part.
- **M4.** `takes-back.ts` says for each step what takes it back:
  - an edit: the old values are written again; archive, restore, a stage with a way back: that step;
  - a journal: turned back on a day, by the form there is; a paper that was issued or carried in: its Void; a payment put on a paper: the step that takes it off; what a posting rule posted: the opposite that rule names. The last three are done on the record's page, where their own review is;
  - a job: "undo that" in its chat;
  - none is named for: stock counts and movements without a posting rule, reservations, periods, bank matching, fixed assets, intercompany and recognition runs, and a Void. The row says to open the record and correct it there.
- **M5.** The list above.
- **“Now” goes by the record**, whose ID the proof keeps beside the answer (never said to the AI); where a name stands twice without one, it says “Cannot be told apart”. The proof keeps a digest of what a report asked, too: where its conditions, rows or sums are others now, “Changed by” says “The report was changed since” and gives no difference. A chart or a file more changes nothing in that.
- **Shoulds.** An answer is written down before the assistant has it; if that fails, it says so. A report that is gone: the old figure, and "Cannot be asked again".

## Done when, and where it is proven
- **A figure from last month beside what changed since:** `test/postgres/books-proof.test.ts`: 3,460.74 then, 3,560.75 now, changed by 100.01. A record: version 1 and its values, version 2 and what differs.
- Act and proof together, nobody can change it, no act without it, taken back once, another person, another company: the same file.
- Each right to a list taken away in turn, over both lists: less, never another value (`oneListAway`, in the same file).
- An act behind 5,001 newer rows, told and taken back; two makers of one name; a report by a linked record, with a second person who may not read it; two reports that read something else after the answer: the same file. Without a database: `source-ask.test.ts`.
- Who is kept to their own records: `books-proof-own.test.ts`. Placed and taken off in Customize, a chat erased, what takes each step back: `books-proof-back.test.ts`. A journal turned back from its proof: `books-gaps-money.test.ts`. One proof for a job: `bulk-agent.test.ts`.
- Controls: `bp1-figure-for-all`, `bp1-any-record`, `bp1-any-value`, `bp1-answer-for-all`, `bp1-other-company`, `bp1-act-without`, `bp1-changed-after`; for the code read `bp1-newest-only`, `bp1-hidden-link`, `bp1-other-source`, `bp1-same-name`; for the last note `bp1-other-question`.

## What ran
On Node 22.24.0 (the machine has no 22.22.2) and PostgreSQL 16. No AI service was called.
- `books-proof`, `books-proof-back`, `books-proof-own`, `books-gaps-money`, `books-ask-rights` green; all seven controls red as declared, one kill each.
- Neighbours green: `bulk-jobs`, `person-ask`, `ai-five-together`, `agent-limits-amount`, `agent-run-store`, `ai-employee`, `trust-substrate`, `source-rights-everywhere`, `role-choices-source-report`, `open-documents`, `ai-limits-button`, `source-list-clicks`; without a database the lists that ask for every new step, table, source or offer, and the drafter; the architecture tests, less those of GitHub and Docker; `regen-shared --check`; `check-expected-red`; the schema snapshot.
- Pins taken again for the new offers in Customize: `company-rule-pins.json` (`targets`, `prompt`); the drafter keeps its size.
- Types: no error in the whole tree.
- After the code read, on Node 22.24.0 and Docker's PostgreSQL 16: `books-proof` (12 cases), `books-proof-own`, `books-proof-back`, `books-ask`, `books-ask-rights`, `books-gaps-money`, `person-ask` green; `bulk-agent` red in the one case named below, green since; `source-ask`, `report-authorization`, `ask-figures` and the lists of tables green; the architecture tests of blocks, tables and controls; types, lint, `regen-shared --check`; the four new controls and the five older ones on `books-proof` red as declared (`bp1-figure-for-all` and `bp1-answer-for-all` now turn two cases red each); `bp1-any-record` and `bp1-any-value` not run again. After the last note, on Node 22.22.2: `books-proof` (13 cases), `-own`, `-back`, `books-ask`, `books-ask-rights`, `books-gaps-money`, `bulk-agent` (at both hours) and `source-ask` green; types, lint, `regen-shared --check`, `check-expected-red`; `bp1-other-question` and `bp1-other-source` red as declared.
- `check-records.sh` ran with the whole history and names nothing of this packet. Not run: the full run, which is GitHub's, and the matrix tests that need Docker.

## Open after the code read
- The other shoulds of the code read were not asked for. So an answer by a kept link, or of a source that judges its rows, reads “Not shown to you” to whoever asked it too.
- A list page always ends today: past 2,000 newer rows it says “too many”. An older act stands on its record's page, and is taken back there.
- A question to a colleague goes by what a report reads today; a figure that was read earlier in the same chat, before the report got another source, is not told apart there.

## Found in the base, not changed here
- **"Turn back" on a journal is refused at its yes where journals carry a job or shop mark** (`journal-turn-back.ts`: `issueConfirmationGrant` wants a review of the gateway for those). Not a figure is wrong; the press fails. The trail's button meets the same there.
- `standing-authority`: `person_works_in` of migration 0410 (ASK-PERSON-1) has no test with a robot yet.
- `agent-run-worker`, "Undo, after a restart too", is red on the base alone as well: an earlier case gives the party another name, and its lookup by the first name seems to find nothing then.
- **Cured here:** `bulk-agent`, “a status with money”, was red after midnight UTC. A day was taken twice, in the test alone: it dated its bills by the UTC day, and the books go by the company's day, which is the day before until its own midnight; a bill of tomorrow is refused, rightly. The bills are now dated a day back, as in `ae2833660d` on packet/AI-SEND-1. Red at 01:30 UTC before; green there and at 01:30 UTC on 1 January after.

## Decisions, one line each
- Migration 0413, provisional, after the four of AI-JOIN-1 and 0412.
- The press compares the version the act left: where somebody changed the record since, it refuses, for taking back would undo that too.

## Test it yourself (local demo, ten minutes)
1. Customize: place both lists. Ask the panel for a report's figure, then let it change a record.
2. Open "What the assistant did": your yes, and how much it had read. Change an entry behind the figure, and open "What the assistant read": then, now, and by how much.
3. Press "Take it back" on the act. Press again: it says that the record was changed.
