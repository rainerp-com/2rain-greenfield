# CHOICE-MEMORY-1: it remembers what was chosen

Status: DESIGN
CI tier: pull request
Branch `packet/CHOICE-MEMORY-1` from 8533dff33 (BATCH-288). Critical: rights, company separation, one migration (provisional 0423). Read from the code; nothing of this is built yet. The figures under "Cost" are measured on made-up tables.

**A company adds this by** saying on a field "start from what was chosen before when ... is the same", **sees then** the earlier choice filled in, with how often and when, **and without it** the field is as before.

**RULE ZERO.** Block: "What a field starts as" (`declareStartingValue`), widened by one more source. A company sets it, changes it and takes it off in Customize on any record type or line it built, and on own fields of built-in types, as the block allows today. No code names a type, a field or a page.

## New rights, tables, functions (for the owner; none is taken as given)
| What | Login | Reads or writes | Why, in one sentence |
|---|---|---|---|
| table `platform.choice_memory_forgotten` | `north_star_runtime`: SELECT, INSERT; no UPDATE, no DELETE | both | Keeps that somebody said "forget this", for which company, field and choice, who and when; the earlier values stand in it as fingerprints only |
| index on `platform.trust_business_change_documents` (tenant, environment, record type, time) | none | - | Finds the newest choice among very many; every accepted change writes one index row more |

No new SQL function, role, permission or login. When and by whom a choice was made is read from the change documents, which this login reads today. The table has row security by tenant and environment, and the company in its key.

## What is widened
| Shared thing | Becomes |
|---|---|
| `resolvedValues` of kind `start` | may say `remembers: {same: [1 to 4 places]}` in place of a linked record. A place is a field or link of the record, or of the record a line stands on |
| patch `declareStartingValue` | `from: "chosenBefore"` and `same: [...]`, each a listed value. `suggest`, `remove`, naming it again: as today |
| `suggestLinks` | also proposes fields, and says how often, when last and by whom |
| `engine-sources.ts` | provider `northstar.choices`, one source for each such field: the list a company sees |
| `step-catalog.ts` | act `forgetChoice`, on a row of such a source |
| `record-fact.ts` | fact `chosenBefore`: this field holds what was chosen before, at least so many times. Other engines ask the same function |

`otherwise` and `otherwiseNext` stay allowed after it (linked places): where nothing was chosen before, the next place is asked. Not together with a mark-up, a price or a set amount.
**Which fields may remember:** those that may start today, with the same reasons for "closed". **Which may be "the same":** one line of text, choice, link, yes/no, number, amount, date, currency. Not long text, a file, an address, a signature or the field itself.
**A link or field that decides something** (`linkIsMoreThanAName`, `fieldIsWorkedWith`, the account a line says) is only suggested on the form, as such links are today.

## What a person sees
- **Form.** Under the field: "Leave it blank and what was chosen before is proposed when you save, if “Supplier” is the same." Save with it blank: nothing is saved yet, the choice stands in the field, marked "Proposed: chosen 2 times before, last on 3 May 2026 by Dana Example. Save to keep it, or choose another one." Leave it empty by the box that is there today. The proposal is asked at that press, so opening a form costs nothing more.
- **Elsewhere** (a button, a step, a file, the assistant's draft): the same function, in `resolveStartingValues`. It is filled in, and the words beside it say "Proposed: chosen before when “Supplier” was the same". With "only suggest" it stays empty and says so.
- **Stored words never hold a count, a day or a name:** others may read the record who may not read the older ones. Those three are told only to the person who asks.
- **A person who changes it** makes a choice ("Chosen by a person"), and that is the newest.

## What counts (the points to settle)
| Question | Answer |
|---|---|
| Which one is proposed | **The newest choice**, however often another was made. So one correction is enough. "How often" is said of the proposed one |
| When was it chosen | The last accepted change that wrote this field on that record. An edit of a remark is no choice |
| Changed after saving | The record counts with what it says now, at the time of that change. Correcting an old record is the newest choice too |
| Drafts | Count: the second draft of a morning should know the first |
| Archived records | Do not count. Taken out of the archive, they do again |
| Voided or called-off records | The program has no general mark for "void" on a stage. The company may name the stages that do not count (`notIn`, listed stages); none named: all count |
| A proposal nobody looked at | Does not count, or the memory would confirm itself. It is told by the words beside it |
| One of several "same" fields is empty | No proposal. Empty is not "the same" |
| Capitals and spaces in a text | Make no difference, as in `same-record.ts` |
| A tie | Two changes never have one time to the microsecond in practice; then the higher record ID, so that the answer is always the same one |
| A retired choice, an archived linked record | Passed over; the next newest that can still be chosen is proposed |
| A choice "left empty" | Is no choice |
| The rule is new | Older records count at once: nothing has to be filled first |

## Rights and companies
- One question for each press, by `StartReads`: may this person read the type, the field, every "same" field, and for a line the record it stands on? If not: **no proposal**. The words are then those of "nothing was chosen before", letter for letter, so nothing hints at more.
- A person kept to their own records: only those count, in the statement itself (`ownRecordsCondition`), never sorted out afterwards.
- A chosen link counts only when this person may open what it points to.
- The company of the new record stands in every statement, as in every read of a start. A type all companies share has one memory, as it has one list.
- The person behind a button, a step or the assistant is the one who presses; scheduled work has its own rights.
- The list rests on the type's list, the field and the "same" fields (`rests`); a role without one of them is not told the source exists.

## "Forget this"
- On a row of the list. The person reads: "Forget that “Account” was 6050 when “Supplier” was Example Ltd? It was chosen 4 times, last on 3 May 2026. The 4 records stay as they are. It is proposed again once somebody chooses it again."
- It writes one row: company, field, fingerprint of the same values, fingerprint of the choice, time, person. Choices made up to that moment do not count any more.
- **Who:** who may change records of the type (its update action) and is not kept to their own records, because it counts for everybody. Asked again at the yes.
- **Once only:** the form's key is unique in the table; the second press says "This was forgotten already". **Two people:** each writes a row, and the later time counts. If somebody chose it again after the page was shown, the yes is refused: "This was chosen again since. Look again."
- **Undo:** choosing it again. No row is deleted.

## The list
One row for each set of "same" values and choice: those values, the choice, times, last, by whom, and whether it would be proposed now. Last and by whom are worked out for the rows of one page only. At most 5,000 rows, else a refusal in words. Nothing appears by itself: a company adds the list as any other.

## When the design changes
Taken off: the field is as before, saved values and their words stay, the source goes, the forgotten rows stay and count again when the rule is put back. A "same" field that is retired: the change is refused and names the rule, as for a source today. Other "same" fields: another memory, worked out from the same records at once. An older program refuses the design (a reader of its own).

## Cost, measured on 200,000 records and 200,000 change documents (PostgreSQL 16)
| Records with the same values | Way | Time |
|---|---|---|
| 5 | all of them, by the index a link has | 1 ms |
| 2,000 | the same | 32 ms, and 13 ms to know that it is not more |
| 20,000 | newest changes first, 5,000 at most, by the new index | 5 ms (all of them would take 292 ms) |
| 100,000 | the same | 1 ms (all: 1,008 ms) |
| same text, no link | the type is read through, no index | 34 ms |

- Up to 2,000 all are looked at. Above it the newest 5,000 changes of the type are walked back; the count says "more than 2,000 times". If none of those 5,000 is one of them, there is no proposal: an old habit is not guessed at.
- No index on the company's own tables: building one is refused on a large live table, and the figures do without.
- To be measured again on the real path with the finished code: the opening of the form (must not change) and the press.

## Left out
A rule out of the memory (BANK-RULES-1), likeness of texts, a proposal while typing, a button on the books' pages (BOOKS-PARTS-1 places the list and the act through the catalogues), memory across record types.

## Tests
"Done when", `test/postgres/choice-memory.test.ts`, on a type made in the test: the third record proposes the choice of the first two; after one correction the next follows it; "Forget" works and says what; a person without the right gets no proposal and the same words as for nothing. Also: a second company gets nothing; a line by the supplier of its record; retired choice; empty "same"; a proposal does not count; a button, a file and the assistant's draft; taken off and put back; a company without it has the same screens byte for byte; by clicking and as a draft.
**Controls** (rights, companies, once-only): the company left out; own records left out; the right to a "same" field not asked; the hint in the words; the linked record not asked; forget pressed twice; forget by a person kept to their own.

## Questions for the reader (the build goes on with the answer in brackets)
1. Outside the form a harmless field is filled in and marked "Proposed". Or always left empty there? [filled in; the company may say "only suggest"]
2. Is one index more on the change documents worth it? Without it the newest among more than 2,000 cannot be told in time. [yes]
3. Does "newest wins" hold also after one odd choice among many? [yes, the brief says so; how often is shown]
4. Is a right to change records enough to forget for the whole company? [yes]

## Order of the build
1. Schema, binder, reader. 2. The read, in `resolveStartingValues`. 3. The form. 4. Customize, by hand and as a draft. 5. Migration, list, forget. 6. The fact. 7. Clicks, controls, costs, record.
