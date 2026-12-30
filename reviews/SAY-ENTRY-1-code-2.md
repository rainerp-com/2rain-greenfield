Verdict: REVISE
bbd0fa340f4491f62ded0477758fb9b6dd49639d

Second read, git only, nothing was run: every "red" and "green" is the lane's word. 6f0e18fdfe is contained; only `git diff 6f0e18fdfe..bbd0fa340f` was read, with the code around it. Four of the five musts are cured. The first one is cured for the ordinary way, but one word that the assistant itself chooses still lets it past. That is one line and one test; after it a look at that line is enough.

`session.ts` is `packages/operations-agent/src/session.ts`, `said-entry.ts` the one beside it.

## Must

**M1, still open by one word. `session.ts:6063`:** `if (sidedPaper(operation) && intent.turn !== 'undo')`.
The exception is meant for taking a job back. But `turn` is looked at also where the intent names no job. An intent `{"operationId": "<the Post>", "selection": {...}, "turn": "undo"}` is taken as a new job (`isBulkIntent` sees `selection`; `#turnJob` wants `job`), the refusal lets it pass because of the word, and lines 6069 to 6077 then take the way of `selection`, for there is no `job`. Nothing refuses a word too many: the tool lists `turn` beside `selection`, and no step before this one looks.
*Harm:* the same as before. Twelve drafts of 1,500.00 become one job. It does wait for a yes, but its card shows no account, day or mark, and on a design without marks on its journals no amount either. The person says yes to 18,000.00 unseen. A model will seldom write this by chance; words in a mail or a record can ask for it, and this refusal is there against just that.
*Cure:* leave the exception out: `if (sidedPaper(operation))`. Nothing is lost, for a Post cannot be taken back as a job anyway (`bulk-jobs.ts:1159` puts back changed fields only). If its sentence should stay for that case, ask for `'job' in intent` as well.
*Test:* in `say-entry-card`, the same job again with `turn: 'undo'` and with `turn: 'rest'`, both refused, no plan. *Control:* `se1-posts-as-job` stands on this line and has to follow it; a second one that puts the exception back.

## The five musts of the first read

| | Cured? | Test and control |
|---|---|---|
| M1 posts as one job | Selection and `rest` yes; not with a stray `turn` (above) | `many journals are posted by a step each, never by a job`; `se1-posts-as-job` |
| M2 a group proves too much | Yes. The whole has to be said or recorded, shares nobody said are marked, parts with amounts are looked at like any amount, and the other side is no longer "forced" beside a marked one. It is kept with the step, also after a restart | unit and database, both examples of the read; `se1-invented-whole`, `se1-own-sum-unmarked` |
| M3 mark gone after a change | Yes. Each line is judged as it stands at the Post, account and amount apart, by the last step that wrote it. See should 1 for the other side of it | created, changed, posted; `se1-changed-line-unmarked` |
| M4 words of another chat | Yes. Opening words are left out for the session and stay in the summary. Later messages of other chats and answers of other people never counted, and the request stays empty until the person speaks | saved and unsaved chat; every line marked; `se1-opening-words` |
| M5 the cost twice in one chat | Yes as asked: months filled in later, and the journals first, in one plan or two, also after a restart; open again once one of the two is gone. See shoulds 2 to 4 | both orders; `se1-cost-twice-later`, `se1-cost-twice-turned` |

Each of the seventeen controls finds its line exactly once and changes one thing for the reason it names.

## The shoulds of the first read

1 to 8, 10 and 11 are taken. 9 is named in the limits. 2 has its test for the AI employee, for a Post and for a turn back, and its control. 4 is proven with a lost answer and with a lost connection.

## New shoulds

1. **What a person typed can be marked as the assistant's.** `session.ts`, `#ownNow`: once this chat wrote a line, whatever stands there is judged as its own. The assistant writes 425.00 and 425.00; the person changes them on the page to 500.00 and 350.00 and says "Post it". The card says of both "worked out by the assistant". No money goes wrong, but the mark is untrue, a mark that is often wrong is soon not read, and the record says flatly "what a person typed is never marked". Compare the value with the last one this chat wrote there; where it differs and no job of this chat wrote it, it is somebody else's. Else correct that sentence.
2. **A bill with two lines.** Twelve journals of 1,500.00 first, then the bill as two lines of 9,000.00 with months each: neither line is 18,000.00, so nothing is said, and the cost is 36,000.00. The record names this limit ("the amount of one bill line"). `totalOf` is there now: compare the lines with months of one bill together as well.
3. **Two costs of the same amount.** Two leases of 18,000.00 each, one by journals and one by a bill: the second is refused in this chat, whatever the person answers, though the sentence tells the assistant to ask. Let their answer decide, as with two journals of one day, or name it in the limits.
4. **A read that fails counts as "not there".** `#asItStands` turns every error into null, and `#countedTwice` then finds nothing. For the marks that is the careful side; here it is not. Refuse, or say it on the card, when the line or the journal cannot be read.
5. **Two lines of one amount on one bill,** one with months and one without: journals for that amount are now allowed, and nothing says which line is meant. Let the card name the line without months.
6. **Drafts of another chat carry no mark.** A chat that writes a draft with its own figures and a later chat that posts it: the second never wrote the lines, so its card has no note. It was so before; one line in the limits.
7. **The number of months nobody said** is not marked, though it decides the amounts just as shares do ("spread the 18,000"). The card lists the months, so it can be seen.
8. The record's sentence on the controls broke in the middle ("`se1-own-word-forgotten`: and from the read").

## Does the cure bring anything wrong

- **Rights:** none new. All added reads of bills, lines and journals go as the person. The two searches of the history run behind the right of the act, within tenant and environment; one gives a day, the other IDs that are then narrowed to the company.
- **A booking without a yes:** none found. The changes make plans stricter or add words to a card. The act after a lost answer is not done again; only the note of it is complete now.
- **Another company:** none. Everything is read in the company of the chat.
- **RULE ZERO:** holds. Bill, line, day and amount come from the binding, the entry by hand from its engine; no type, account or page is known by name.
- **"No migration, no grant, no new right"** is still true: nothing under `db/` moved, no entry of the closed list, no function. Two sentences of the record are not true as they stand: "a job over many records is refused" until the must is cured, and "what a person typed is never marked" (should 1).
- **Texts:** no names of people, products or private projects.

## For whoever joins it

- All notes of the first read stand: two ways to do an act (this packet and `packet/AI-SEND-1`), `INTENT_WORDS` of `packet/BOOKS-READ-1` without `each`, `steps`, `act`, `answers`, and conflicts in `session.ts`, `run-talk.ts` and the lists. `packet/BOOKS-READ-1` has moved to 59560b5014 since; no new trial merge was made.
- `alike` of a step engine takes a third argument now (`means`), as does the gateway of the acts.
- The line in `run-talk.ts` that leaves out the opening words must survive the join, with its control: taking the other side's `learnWords` brings must 4 back without a conflict that shows it.
- `run-worker.ts` adds `actKey` from the receipt in two places. Where `actDid` of the other packet is taken, these two go.
- `say-entry-card` is in suite 866, `say-entry` in 865, `say-entry-spread` in 867; the shares are generated again at the join.

## For the owner

Nothing new to allow since the first read.
