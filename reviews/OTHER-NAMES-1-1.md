Verdict: REVISE
40f0eabc4befdcf84a5899c1d26825e400b59be2

Read: the difference c110f6b0bc..40f0eabc4b, by git only. Nothing was run: what the record says was measured, green or red is taken as written.

**In short:** the block is general, and rights and companies apart are held in the code. One must, small: a box to choose from offers a record that was merged away, and this needs nobody to turn the block on. It holds for items as they are today.

## Must
1. **`recordChoices` offers removed and merged-away records found by another name** (`packages/postgres-provider/src/record-choices.ts`, `called`).
   - The list search leaves removed records out (`includeArchived: false`, `!record.archived`). What a name finds goes another way: `otherNamesIn` gives the record a name links to, without asking whether it still stands (the join in `listFromSql` has no such condition). It is not in `found`, so it lands in `lost`, and `readRecordLabels(..., true)` reads removed records too. That `true` is there for what was chosen before. The only thing dropped after it is a record the person may not open.
   - It happens with items now. The aliases of an item that was merged into another stay live under the duplicate (`record-merge-references.ts`: "aliases and addresses stay with it"), and the block reads aliases without being turned on. Type such an alias and the box offers the kept item, and beside it the dead one: "Old item, also called X", with no word that it is gone.
   - The harm: these boxes stand in front of steps on stock and links (hold stock, move goods to another company, change a link, make a row). For a hold, the check of the choice is `recordChoices(..., [], [chosen])`, which lets a removed one through. A recall that lands on the dead item does not hold the goods of the kept one. I did not follow each step to its end; a later one may refuse. The box must not offer it in any case.
   - The codes of a partner had the same trap and close it (`shownOf`: "a name alone may be of one that was removed"). The scan, the file and the assistant are right (`recordsCalled` drops removed ones).
   - Cure: only live records through `called`: read those IDs through the type's own list with `recordIds` and `includeArchived: false`, as `find-read.ts` does in `placed`, and keep the removed ones for `chosen` alone. That also keeps the sentence above the function true, that somebody who may not list the type is offered nothing. Test: an item with an alias is merged into another; its alias offers the kept one only. A control that puts the old way back must turn it red.

## Shoulds
1. **The assistant is told "exact" for a word that only means the same, or for part of a name** (`operations-agent/src/session.ts`, `resolve`, the last step). One record from the list search is "exact". The list now also finds by the word list and by part of another name, and `#list` drops `searchedAlso`. So "skid steer" gives "Compact loader 12" as exact, and "bets" gives "Harness RX-1" as exact, neither with a reason. The record says another word is never "Exactly", and that the assistant says by which name. A card still stands before every write. Cure: hand on `searchedAlso` and the name it was found by (`foundByName` is there), and do not say "exact" where only those found it.
2. **`otherTexts` works out the same words again and again, on the thread that serves everybody** (`canonical-model/src/other-names.ts`). For each run of words in the typed text it folds every word of every row anew: a text of 40 words has 820 runs, with 200 rows of three words that is about 490,000 folds for one list, and the search over everything does it again for each type and each look. By my estimate, not measured, that is seconds. It needs a long word list and a long text or one with short words such as "in". Cure: fold the rows once into a map from word to row, look each run up in it, and bound the length of a run by the longest entry. Put the case in a test.
3. **Beyond 200 rows of the word list the right row can be left out without a word** (`MOST_WORD_ROWS`). The rows are picked by "holds a typed word anywhere", in the order of their IDs, so "in" or "of" can fill the 200 before the row that matters. Cure: words of two letters only as a whole entry, the best rows first, or say that not all words were looked at.
4. **`recordsCalled` does not look at `more`.** It reads 100 rows that hold the text exactly in any of their texts, then keeps those whose name it is. In a list of the company's own with a second text that is often the same, a second record of that name can lie behind the 100, and a file takes the first. Rare, but silent. Cure: with `more`, a file says that it cannot tell, as `sameName` does with "unread".
5. **Say in the record that a name holds its record.** The link of a list that is made is `archiveBehavior: 'restrict'`, so a record with a live name cannot be removed until each name is. The record says this of a merge only. The approver should read it too.
6. In `recordNamed`, a read of the names that fails throws away a record that was already found by its own name, and answers "nobody is called so". It is safe, but wrong: say that it could not be read.

## The two things to judge
- **The limit of 12: the record is right, the order was not.** In `searchPredicate` a column without a segment in the key goes to the per-row reading, and so does one that can be longer than 500 letters. That holds for all ways of matching, and for the linked name and the names themselves. So no text is left out and there is nothing to warn of. To tell the approver what it costs is the honest form of what was asked, and the test has the 15th text and a word after 800 letters.
- **The line in `catalog-extras.test.ts`: rightly turned round.** It said that a box finds nothing by an alias unless it asks for aliases. The order wants the opposite: items use the same block, and a name is found when choosing a record in a form. It is still an exact comparison, not a weaker one. The right is asked all the same, only quietly (`namesToSearch`).

## Looked at, and right
- **RULE ZERO.** No type, trade or page is known by name; a list says by its own design that it is found by its lines, and that is how the aliases come in. The page part, the way to add and the places of the search are entries in the shared catalogues. Proven on a made-up kennel. The words "Other names" and "Words that mean the same" are names of the block.
- **Rights.** Names and words are each asked for by the right of their own list, in the companies the list reads. A hidden name field, a person who sees only their own, or a refusal leaves them out without a word. The search over everything reads each record through its type's list as the person. "More" counts only names this person may read.
- **Companies apart.** Every read of names carries the company of the list; a shared list never reads names that belong to a company; a name of one company on a shared record is refused by Customize and by the compiler. The control breaks the line that does it.
- **Two that share a name** are asked in the search, the scan and the file. Another word never opens a record by itself in the search over everything.
- **No migration, right, table, login or package:** true. `package.json` only gains the new unit test in its list. The workflow file changes only in shard numbers and in the split between its four jobs.
- **Closed:** the block stands in the list that waits for a review of its own.

## At the join
- As the record says: rung 324 and the shards are provisional, and the assistant's first call has 14 bytes left.
- That a role with its own records and other names refuse each other follows from the list of parts that may name such a type (`role-reads.ts`, `OWN_PARTS`): `otherNames` is not on it, so it is refused by default. No test of this piece shows it.

## For the owner
- Turned on by nobody, one thing changes at once: the aliases items have already are now found in every box that chooses an item, and in files. Where an alias of one item is the name or code of another, a file now asks which one is meant.
- The words that mean the same are one list for all companies.
