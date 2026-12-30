# OUTSIDE-1, piece E · Erasing words and files of a record after a time

Status: DESIGN, 29 December 2026. **Nothing real is erased by anything here;** nothing is built and nothing was run. Tier: **Critical** (it cannot be undone). For any record type, not only requests.
Read: ADR-0010, ADR-0019, ADR-0078, plan 7.4, 7.5, and the lines named. *Inferred* and *not tried* are said. `pp` = `packages/postgres-provider/src`; four digits = `db/migrations`. Days and numbers are proposals.

## For the owner

1. You say for a record type which words and files go, and how many days after what; before anything goes you see how many records that is, and you say yes to the rule with your passkey.
2. The record stays as a bare row, with its number, dates, stage and amounts, and says "Erased by your rule on 3 June".
3. Money, stock, tax, signed papers and everything a booking in the books rests on are never erased, and anybody you allow can put "Do not erase" on a record.
4. What is erased cannot be brought back, and a backup keeps a copy until it runs out.
5. **May a rule you signed erase by itself, without a yes for each record?** *Advice: yes, with 180 days for requests nobody answered and 30 for a photo of an identity paper.*

## 1. What is built today
- **No record of a company is erased.** Records are archived; a file is taken off and kept (0370); the history of changes only grows (0006). ADR-0010 leaves erasing to "a new ADR". ADR-0078 allows it for files, each list of files seen beforehand and confirmed by a second person; no writer of it was found.
- **What the platform keeps for itself is erased after a time:** reviewed input a day after it ran out (0213), the journal of a task (0214). A file version carries a `retention_class`, a name without days (0044).
- **What helps:** `document_link_held` says in words what rests on a file (0370:68); the manifest of ADR-0019 names every table that holds a customer's rows, and a table without a line in it fails the test.

## 2. What a person sees and sets
**The block: "How long it is kept"** (`declareErasing`, new). No block of today says that words end: "Kept while" and "Kept links" say what may not be taken away. It works on every record type, also on one a company made, and on its lines. A field of files uses the same block. The form "Ask outside" only shows its days.
- **Which fields:** words, address, email, phone, a date, a choice, files. **How long after what:** made, last changed, a stage reached, or a date field. **In which stages:** none is assumed. **At least:** a time the company must keep the record, which wins.
- **The page of the rule**, before the yes: how many records are due today and how many in the next 30 days; the first twenty; which are held, and why; what stays; which fields elsewhere are filled from an erased one (they are fields of their own and are **not** followed); how long backups keep a copy. "This cannot be undone" stands beside the passkey.
- **The yes** is the owner's, over the digest of the rule. More fields, fewer days or another "after what" waits for a new yes; fewer fields and more days hold at once. A change of the design at one of its fields stops the rule until it is signed again.
- **The first run is seven days after the yes.** An ordinary list, "Goes in the next 14 days", stands on a page with "Do not erase" beside each row. More than was said at the yes and a fifth on top in one night: it stops, and says so on every page of the owner.

## 3. What goes and what stays

| | |
|---|---|
| **Goes** | The chosen values of the record and its lines, and the same values in every copy the platform made of them (section 4) |
| **Stays** | The row, its number, company, stage, links, amounts and quantities; who did what and when, with "erased" in place of the values; the row in "What was erased": which rule, record and fields, when. Never a digest of a value, for a short word can be guessed from it |
| **Refused when the rule is made** | A field of money, a quantity, a number of the record, a stage or a link; a field that a price, tax, posting, booking or numbering reads |
| **Held, however old** | A record, or one its lines or files belong to, that a posted entry, an issued or received bill, a payment, a stock movement, a tax figure, a time paid, a signature or a customer's answer rests on. Nothing such an entry rests on is ever erased, words and papers included |

- **One question, `erasing_held(record)`, asks every table that can name a record or a file.** Each such table stands in one list as *holds*, *is erased with it* or *does not matter, because ...*. A table that is not in the list holds everything: a new engine that forgot it stops the erasing, never the other way round.
- **"Do not erase"** is an act on any record, with a reason, for who holds a right of its own; the owner may put it on a whole type. It counts from the commit it is pressed in, also while a run is under way. Taking it off needs a reason, and the record then waits seven days more in the list.
- **What the law makes a company keep** the company enters under "at least". We give no legal advice, and the page says so.

## 4. Copies
| Where | How |
|---|---|
| History (0006), events, receipts of acts (0009), approvals that wait, questions to a person (0394), workflow and task journals | The value is replaced by "erased" in the same transaction, by one function that can do nothing else; the row, its time and its person stay |
| Search | It goes by the record's own columns and the index made from them (no separate store of texts was found), so the words are gone with them. The database's own old row versions go at its next clean-up |
| Files | The bytes go when no other version in the same scope names them, under the lock of ADR-0078. Name of the file and scan words go; the version's row stays |
| Small pictures | `outside_pictures` in the same commit, as 0411 asks |
| Places found for an address (0052) | The row that was found for this record's address |
| Papers made here | A paper that was issued, sent or signed is held. A draft is a file of its record |
| Emails | Subject and words of an email of that record; that one went, when, and to which record stays. What reached a mailbox is out of our hands |
| Import files (0107) | The whole file, for it holds other people's rows: after its own days, set once for the company |
| Saved analyses, memory of the assistant (when built) | They keep a line to the record they came from and go with it (ADR-0091, AI-MEMORY) |
| Files that somebody downloaded, a webhook that was sent, the owner's own exports | Not reached. The page of the rule says so |

**Backups.** They keep a copy until they run out. How long is a setting of the installation, shown on the page of the rule and on the privacy page; without it no rule can be signed. **After a backup is put back, nobody is let in until** the list "What was erased", of which a sealed copy is kept outside the database, was applied again and every rule ran once.
A key for each person, thrown away at the end, would reach backups too. It changes how every record is stored; advice: not now.

## 5. Who does it
A worker with a login of its own (`north_star_eraser`: no table, three functions: what is due, erase this one, say what went), so **a new login that needs the owner's yes when it lands.** `erasing_do(record)` asks rule, yes, days, stage, hold and `erasing_held` again under the record's lock, and does one record whole or not at all. Twice does nothing. No page, app, workflow, sandbox code or assistant can call it; the assistant may draft
the rule as it drafts every block. *Later, same function:* "Erase this person now", by the owner's passkey for one record.

## 6. Pieces, tests, controls
**E1** rule, hold, preview and the list of what is due; nothing goes. **E2** words of records and all copies of section 4 in the database. **E3** files, pictures, import files. **E4** the step after a restore. E1 to E3 have a migration. Real strangers wait for all four.
- **The test that counts:** made-up types with stages, without, and with lines. A planted word is put in every field, changed, approved, searched, imported, sent; after the run **every column of every table is searched for it, and it is nowhere**, nor its bytes. A second record with the same file keeps it. The books, stock and totals are the same to the cent before and after.
- **Controls**, each red for its own reason: a record a posting rests on; one by its line only; a hold ignored, also one pressed during the run; a day too early; another company's record; a rule nobody signed, or changed since; the history keeps the value; bytes gone that another version needs; a table that is not in the list; a restore that lets people in first.

## 7. The decision to be made (text of the new ADR; its number is taken at the join)
> **ADR-NNNN: A signed rule may erase words and files of a record after a time.** Status: proposed. Tier: Critical. Amends ADR-0010 (its last paragraph on purge) and ADR-0078 (retention, for timed rules alone).
> **Context.** Records may hold words and papers of people that a company must not keep for ever. ADR-0010 allows no purge without a new decision and wants a preview and an approval for each; a rule that works every night cannot ask each time.
> **Decision.** (1) A company may declare for a record type which fields and files are erased, how long after which event, and how long they are kept at least. (2) The approval ADR-0010 asks for is given once, for the rule: by a person on the owner's seat, with a passkey, over the exact rule and after its preview. Anything that erases more or sooner needs a new one. For such a rule this stands in place of ADR-0078's second approver for each list; erasing without a rule keeps both. (3) Nothing that a posted, issued, paid, taxed, counted or signed fact rests on is erased, nor money, quantities, numbers, stages and links; a table that is not classified holds. (4) A hold by an authorised person stops it at once. (5) The row and its history stay, with a mark in place of the values, and a list without values says what went; both are the tombstone. (6) It runs as an administrative process with a login of its own. No page, API, import, workflow, app or assistant can erase: plan 7.4 stands. (7) After a restore the list and the rules are applied before anybody is let in. (8) What a backup, a sent email or a download still holds is said to the person before the yes.
> **Consequences.** The history is no longer unchanged for ever: it may lose values, never rows, times or persons. Erased values cannot be restored by any tier of ADR-0019. Every new table that names a record or a file must be classified.
> **Evidence.** Plan 7.4 and 7.5; ADR-0010, 0019, 0078; `document_link_held` (0370).
> **Enforcement.** The compiler refuses a field of (3); the test that searches every column; the list of tables compared with the manifest of ADR-0019; the controls of section 6.

## 8. Not verified
Whether every table that copies a value can be found from the manifest alone (E2 begins with that list; the ones above were found by reading). How long a night takes with 100,000 records. Whether "erased" fits every reader of the history, Undo above all: it must refuse to bring back an erased value. How backups are made and run out is a matter of each installation and stands nowhere in the repository that I found. The law of any country: a company asks its own adviser.
