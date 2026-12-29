# BOOKS-ASK-1: ask the books, and BOOKS-PROOF-1: every answer shows how

Status: DESIGN
CI tier: pull request

Base: packet/AI-JOIN-1 at 24ca2bebca. Migration 0425 (provisional). No AI service is called.

**RULE ZERO.** Which blocks make this? The report block and the lists over the shared catalogue (`engine-sources.ts`), which a company places in Customize already. The assistant becomes one more reader of the same catalogue. Nothing here names a list, a type, a trade or the books; the ledger only adds columns to its own source.

# Page 1: BOOKS-ASK-1

**A company adds this by** adding a report, or a list or part over what an engine lists, in Customize. **It sees then** answers of the assistant with figures and the way down to the entries. **Without it** the assistant has nothing about that source: not its name, not its columns. Taken off, it is gone from the assistant too. The records of a list the company has can be added up as well.

## What is widened
- `erp_query`: `queryId` also takes the ID of a report or of a source; for a list of records, its own query with `by`, `figures` or `rows`. No sixth tool. Arguments:
  `from`, `through`, `compare` (before, yearBefore, or days of its own), `by` (columns; a day also by month or year), `figures` (columns, all, in or out), `conditions` (the words of `erp_plan`, asked of columns), `rows` (the single rows), `day`, `days`, `also`, `chosen`, and `line` (one line of a report, taken apart).
- `source-report-run.ts` answers it: the same rights, snapshot, SQL and composer as a person's report. Three things are added there: rows sorted only out of ONE line of a report, a day by month, and the single rows with their records.
- The ledger's source of posted lines gets the paper of an entry (a record that opens) and one column for each mark the company named.
- The business map gets the reports and sources this person may read, with their columns; the contract of each says all of it.
- The statements written earlier take their days: `inquiry` reaches the reader that has it.

## What comes back
- For each row its figures, the figures of the other time, the difference, and its share of the whole difference (one decimal). The largest first, days in their order. Rows that do not fit are added up in "others", so that the parts always make the whole; the whole is given and it is said that the parts were added up to it. All in fixed code with exact decimals; the prompt forbids the model to add up.
- `down`: what to ask next for the rows behind a row, already written, so the model copies it.
- Never one sum over two currencies or units. Rows without a figure are counted and said.
- What was sent and not used stands in `notUsed`, for every kind of query. A word of a source or a report that cannot be used is a refusal that names it and lists what there is.

## Refusals and what is kept back, in words
| When | What the assistant is told to say |
|---|---|
| no right to what it rests on | "You may not read what this rests on, so no figure of it is given." |
| one figure or name is kept | the row stays; "Not shown to you" at the figure, with its name in `keptBack` |
| a part is left out | the sentence every report has: "Not everything is shown to you …" |
| more than one answer can hold | "Too much for one answer: a shorter time or a condition"; never a part as the whole |
| not in the company's design | "No report or list of this company reads it" |
| a choice is still to be made (goods count when paid or sold) | the source's own words |

## Rights, companies, cost
- Asked in `restsAsker` through the run, and nowhere else; a report is asked with its own right as well. The company comes from the session, never from the model.
- Two people at once, once-only, undo: it only reads. A design that changes: names are looked up in the release of the request.
- 10,000 records: one grouped statement for each figure and time, 2 s a statement and 5 s in all, as for people.
- **Stored: nothing.** Grants: `ledger_source_lines` is made anew with one column more; same reader, same gate.

## Proof
30 questions with written answers, to the cent, on types a test made; "why was it higher" by job against the report; a person without the right; a second company; added and taken off.

## Left out
A report that sorts by what stands against its rows (cash flow) is read whole but not taken apart by line: the source is asked instead. Charts. Two lists in one report (BATCH-291).

# Page 2: BOOKS-PROOF-1

**A company adds this by** placing the list or the part "What the AI did and read" on a page in Customize. **It sees then** each act and answer of the assistant with its proof. **Without it** there is no list, part or button; the proof is kept all the same (order: "always there, unseen").

## What is kept
One row for each act and for each answer that read something: who asked, which chat, when, which record and step, and under what it was done: a person's yes, or alone, with the limits that were looked at. Beside it, apart, its contents: each read (what was asked, for which days, at which moment, the state: version of a record, or the figures with their rows), the steps before it, and old and new values.
- **An act** is written by a guard on the receipts every step already leaves (`semantic_operation_receipts`), in the act's own transaction: no receipt without its proof, no proof without its act. No engine is changed.
- **An answer** is written when it is given.
- Append-only: a guard refuses change and deletion, for everybody. Only contents can be emptied, once, when their time is over.
- **How much and how long is the company's:** an owner says "keep figures for … months" or "for good"; for good is where it starts. We set no limit; a read too large for one answer was never read.

## How it is read
- A source, `northstar.aitrail:source.acts`: a list, and a part of any record's page. Columns: when, who asked, what, the record, under what, what it read, whether it can be taken back, and a page with the whole of it.
- That page shows each figure as it was, what it is now, and the difference. "Now" is the same question asked again at that moment.
- **Nobody learns what they may not read now.** A row stands on the right to its record today. Each read is judged again for whoever looks, by the same `restsAsker`: a figure is told only to who may read all it rests on today, whole. Otherwise "Not shown to you". An answer about no record is seen by who asked it alone.

## Take back
One press on the row, through the shared step catalogue, only where the operation declares its inverse: it asks the ordinary gateway, with the version that the act left. Changed since, or no inverse: refused in words that say where to do it. The press is a step like any other and leaves its own proof. Twice pressed counts once.

## For the owner (nothing taken as given)
| New | What it is, in plain words |
|---|---|
| table `agent_trail` | one line for each act and answer of the AI |
| table `agent_trail_contents` | what it read and the values, which can be emptied |
| table `agent_trail_keeping` | how long a company keeps the contents |
| `agent_trail_answer` (pages, worker) | writes down what an answer read, for the person it answers |
| `agent_trail_rows`, `agent_trail_open` (pages) | read them, one company, only types this person may read |
| `agent_trail_keep` (pages) | an owner says how long |
| a guard on `semantic_operation_receipts` | writes the proof with the act |

No new login and no right on a table. New kinds of change wait for a review of their own.
