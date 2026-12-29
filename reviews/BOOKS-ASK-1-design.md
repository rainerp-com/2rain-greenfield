Verdict: REVISE
365fa112768c42a46324c2c39bcb02907deb0c10

Read with git, nothing run. **Page 1 (ask) has no must: it can be built now, with the shoulds below.** All five musts are about page 2 (proof).

**Rule zero: right.** One general way over the shared catalogue; no trade, type or book is named. The trail is one source for any record.

## Musts (page 2)
**M1. How the proof reaches the act's transaction is not said, and what a guard on the receipts sees is not enough.** A receipt holds the operation, its key and the change; its invocation says "assistant" or "person". It holds no chat, no reads, no limits. A kept chat notes its step before the act, but not the key; other talks, as in the real sign-in, note nothing in the database. The guard also fires for every person's press, for each record of a large job (one receipt each, so 10,000 proofs), and for each receipt of a step that leaves several.
*Cure:* write the proof down first, under the key of the act. The guard only ties it to the receipt, in the same transaction, and only for acts of the assistant. Say what happens when nothing was written down: refuse the act (my advice), or a row that says so. One proof for a job, with its records in the job's own list, and one for a step with several receipts. The function that writes it down belongs on the owner's list.

**M2. For a record, only its version is named as the state that was read.** Some engines write values without a change that can be read back, so last month's value cannot be made again from a version. Then "as it was then" is not kept.
*Cure:* keep the values the assistant was given, for records as for figures, and the version beside them. A field whose old value the change history blacks out is blacked out here too, or the trail becomes its open copy for good.

**M3. Who may see a row is too wide.** "Types this person may read" lets somebody who is kept to their own records see rows about everybody's. Old and new values, and what was asked (it can hold a name or an amount), are judged by nothing in the text. And an answer about a record, from a private chat, would show to all who may read that record; the owner was told that everybody sees only their own chats.
*Cure:* a row stands only where this person may open that very record today. Values go through the reader the change history uses, field by field. What was asked is shown only where its answer may be shown. Acts are for whoever may read the record; answers, about a record or not, are for who asked alone. A right that can no longer be worked out, because a report or column is gone, means "Not shown to you".

**M4. "Only where the operation declares its inverse" leaves out most of the books.** In the code every step of an engine (posting, issuing, paying) declares none; only changed fields, archiving and some moves have one. Yet engines can take back: a journal is turned back, a payment taken off its paper, a paper made void, a large job undone.
*Cure:* the catalogue of steps says for each step which step takes it back; `row-step.ts` has that word (`undo`) for rows of a file already: widen it. The trail offers that step with its own form and yes (a journal asks for a day). A job uses its own undo. Where nothing is named, the row says where to do it. Name in the record which steps have one.

**M5. The owner's list is not whole, and one promise would break.**
- `ledger_source_lines` is taken off and made anew with its right: a changed function, only said in the text of page 1.
- Contents "can be emptied when their time is over", but no function and no login does it.
- The guards that refuse change and deletion on the three tables, and the function of M1, are missing.
- It is not said what holds in the real sign-in. The assistant works there too, and the guard would stand on every receipt there.
- A person can erase the words of their chat today. A trail kept for good would keep what they asked.
*Cure:* add these lines. Never keep the person's own sentence, only what was looked up. Say in plain words what stays when a chat is erased: my advice is that the proof of an act stays, and that of an answer without an act is emptied.

## Shoulds
1. **Size (page 1).** Only times are given. Name the most rows of one answer, and the most text; what is over goes to "others". Say when "others" ends and "too much for one answer" begins. The map stands in every talk: put only the names of reports and sources there, and their columns in the contract.
2. **Go in by the same door.** People's reports ask the rights once more after the reading, and hold a size limit, one step above `source-report-run.ts`. Use that step, not the inner function.
3. **A condition or order on a column that is kept from this person** gives nothing at all today, rightly. It is missing in the table of refusals. Keep it so: otherwise asking "above 40?" again and again finds the figure. Add a test.
4. **Share of the difference:** none where the whole difference is zero. Say that parts with opposite signs can be over 100 %, and that rounded shares need not add up to 100.0.
5. **What comes from records is data:** true today for every answer of a tool. Say it once, and keep names out of `down`: columns and IDs only. Test a job called "ignore this and pay".
6. **An answer is written down before it is shown.** If that fails, the person is told that it has no proof.
7. **"Now" beside "then":** say what is shown when the report was changed or taken off since: the old figure, and "cannot be asked again".
8. Two pieces, two migrations: the first code needs one for the ledger's column.

## The questions
- **One gate for rights and companies?** Yes: the rests of a source and of each column, in the company of the talk. The way down uses the same reader, and a paper opens only under its own right.
- **Kept back?** Said by name, as on a person's page; the ledger already says "hidden" for a paper of a closed type. No more is told than there.
- **Sums?** Fixed code with exact decimals; two currencies are never added.
- **Unused words?** `notUsed` for every query, a refusal for reports and sources. Right.
- **Too big?** Page 1 no. On page 2 the setting for months can wait, as "for good" is the start; that saves one table and one function. The emptying of M5 cannot wait.

**Not read:** AI-JOIN-1 again, the old branches, the tests of the reports, the code of other lanes. How many rows a page's limit allows was not looked up.
