Verdict: ACCEPT
78e6e2d89bdd73beec4837b2807de05aff21ddbd

Read with git only: the eleven commits of this piece and the hand-made parts of its three merges. Nothing was run; the counts of tests are the lane's. RULE ZERO holds: everything goes by the shape of the answer or by the engine; no type, trade, page or report is known by name.

## Musts
None. The four musts of the design read are cured in the code, not only in the record.

## The eight questions
1. **Each row once, or a refusal: yes.** A list is asked again for the rows that fit, and the mark comes from that read. On the next page the rows before the mark are read again and compared by ID and revision. A row that came, went or changed there gives "begin again"; one behind the mark is simply read. Sources, grouped reports, single rows, searches and the lines of a record do the same. The ledger holds the version of the whole books. One row that is too big is refused by name, with a mark that goes on behind it. Rows kept from the person are never counted.
2. **The mark tells nothing.** It is a place and a check over rows this person was given. It has no signature and needs none: the rows are read again with the rights of whoever sends it. Another person or company is refused, or gets only what they may read anyway. A kept value is replaced by words before the check is made, so it cannot be guessed from the mark.
3. **Told now:** names of links only after the right to that name was asked; a link to another person's record comes without its ID, as on the page; "of 62" counts only the rows this person may see; a kept field is named, never its value. One place tells a little too much: should 1.
4. **Unknown words** are refused in every kind of query and in a plan. I found nothing that worked and is refused wrongly, except the host's own word in one test, which is right.
5. **The number of an entry** comes from the two ledger functions with the person's own right and counts as a read of the books for a colleague. **The long plan:** the card and the kept plan are whole; only what the assistant is told is shortened, and it says which parts. Nobody can say yes to something that the card did not show.
6. **Speed:** no wall, but the work grows with the square of the pages: should 4.
7. **Tests** stand on made-up barges, harbours, crates, punts and piers. The six controls each put back the fault they name. All 8,738 places that controls of the repository name are found exactly once. The changed older tests follow the ruling on unknown words; none is weaker. The first step is one letter shorter.
8. **Joins:** below.

## Shoulds
1. **Do this one before it lands (small): an example without the right.** The design read asked that an example is made only from an operation or query this person may use, after that was asked. The contracts do so ("denied"). A refusal of a wrong shape does not: in `session.ts`, `#query` and the two places in `#plan` make the example first. So someone who may not open a list and asks it with a made-up word is told its first column; for an operation, its required fields, the record types it links to and a first choice. These are names from the design, never a record or a value, and the required fields were already told before. Cure: ask the same right as the contracts (for that one ID); without it, answer "denied" and give no example. One test: a person without the right, one list and one operation of a made-up type. The record says all of the design read is built; correct that line until then.
2. **An error on the number must not cost the journal.** In a plain read of a journal, a failing or slow look at the ledger's day fails the whole read. The post and the reading back catch it; do the same here. The number is then missing.
3. **The same question in another order** is taken for another question, because the check writes the words in the order they were sent. Put them in a fixed order first (`canonicalize` is there).
4. **10,000 records.** Every further page reads all rows before it again: whole rows in portions of 2,000, not "their IDs" as the record says. That is 100 to 400 pages for one long list; a source runs twice for each page and stops at its time limit, in words. Measure it once on 10,000 rows; if it is slow, read only ID and revision for the check.
5. **A plan that is still too long after all details are gone** goes out longer than the limit. That can happen only with very many steps. Refuse it before it is kept, with "make two plans".
6. **The start of the finder** (`context`) and a page of its search are not fitted; too big means "ask for less", which `context` cannot do. Only with several hundred record types; before, it was cut in silence.
7. Two tests are missing: a row that is changed (not only one that came or went) before the mark, and the mark of one person sent by another.

## Traps for the join
**With `packet/AI-SEND-1` (71b0e89598):** two files clash.
- `session.ts`, `#factsOf`: keep both sides. `const catalog` is still used below the new part for an act.
- `session.ts`, the loop over the steps of a plan: the part for an act comes first, then the check for unknown words. The other way round every act is refused, because "act", "on" and "answers" are not in the list of known words. Nothing slips through: an act checks its own words.
- `session.ts`, the loop that calls `#moneyStep` is joined without a clash but still goes over all steps. Let it use `ofTheDesign()` like its neighbours. Today it does nothing to an act.
- `refusal-words.ts` joins without a clash and then holds `agent.noProof` and `agent.proofKept` twice, with the same words. Take one pair away, or the type check stops.
- `ci.yml` clashes in the lists of test groups: make them again with the tool, never by hand. Both add files to groups 862 and 863.
- `question-list.ts` and `workflow-off-and-back.ts` come in on both sides, with the same content.

**With `packet/BOOKS-ASK-1` (3c77403a71):** no clash. Its `asks` lands beside `from` in both files, as it should. This piece no longer has `notUsed` in `askSource`; nothing there needs it. Run `books-proof`, `books-read-proof` and `source-ask` together once.

After either join all controls still find their place exactly once (8,739 and 8,744).

**For the full run:** the 28 database files and `preflight` were not run again by the lane after the last two points, and four checks that need real Docker were red in its sandbox. The full run has to show them green.

## The owner's list
Nothing to approve: no table, migration, function, login, right, page or button. In words: the assistant is told the names of linked records that the person sees on that list, never more; and of a posted journal its number, if the person may read the books.
