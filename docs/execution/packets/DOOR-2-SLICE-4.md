# DOOR-2, slice 4: Ask

Status: CODE FINAL. Branch `packet/DOOR-1`, on slice 3. Migration `0404_program_door.sql`, section 9. Critical: rights, company separation, once only.
CI tier: pull request

## For the owner: every new right of this slice
Nothing is open: no command starts the door, it has no address, and in a signed-in store nobody answers an app yet, as nobody answers a workflow there. **The yes is always a person's, by their own right, on our page.**

| New or changed | Who may run it | In plain words |
|---|---|---|
| `program_ask_open` | the part that answers | Puts one question of the app that is calling in your list. It hands in the act and the values it would like, and at most 300 signs of its own words. |
| `program_asks` | the same | How its own questions stand. Not who answered, and not why not. |
| `program_ask_withdraw` | the same | Takes back a question of its own. |
| `program_ask_rows` | the pages | What apps ask, for the list and the review. Who is told of a row is asked by the pages, as for a workflow. |
| `program_asked_for` | the pages, and their reading half | The name of the app beside a change in the history of a record. |
| `workflow_answerable`, `workflow_take_proposal`, `workflow_proposal_rows`, `workflow_unanswerable`: changed at one place each | as before | They learn that an app can be the one who asks. |
| table `workflow_proposals`: who asks, what an app asks, and with which of its keys | nobody directly, as before | One list for what waits for a yes. |
| `shared_of_one_company`: changed at one place | as before | An ask that is over does not count as use of a record that all companies share. |
| **contacts, items, locations and every other list of all your companies** may be asked for | a role you make | Never alone: an app asks, and somebody who may change them for all companies says yes. |

**What a taken-over part could do:** put questions in your list, at most as many as the limits below, with values and words of its choosing, in the name of an app that is calling. It cannot answer one, and it cannot make a page of ours show another figure than the one that is done.

## RULE ZERO: which blocks make this, and can a company build the same without us?
No new list, button or page. The source "Proposed by a workflow" and its two buttons take apps too, and call themselves "Asked by a workflow or an app" once a design has a role for an app. In a design without one the list keeps its words; only what the two buttons are explained to do is worded for both. A company makes, moves and leaves out the list in Customize, or puts the question on the record's own page.

## 1. The calls
`POST /v1/<app>/ask` with `act`, `key`, `values`, `links` or `record` and `revision`, and `says`. It reads back `ask` and `stands`. `/asks` tells how all of its questions stand (the 200 newest), or one. `/withdraw` takes one back. Any other name in a call is refused, a person's too: **an app asks for nobody and names nobody.** The page for programmers has an example of each, and the test sends it.

- The same key gives the same question, however often; for something else it is refused.
- Every record it names, also by an ID in a field, must be there, of a list it may read, at the revision it read. Otherwise: "Nothing here that this app may use", one answer for all.
- **If nobody of the company has the right to the act, the app reads that at once.**
- Limits: 100 waiting for one app, 200 for all apps of a company, 100 new in 24 hours for one app.

## 2. What a person reads
- Who sees it: everybody whose own right lets them do this act there. Nobody else is told that it exists.
- **The review is worked out when they open it**, by the act itself, undone at its end: what each field is now and what it becomes, or the new record with its number and price. Then: which app, who made it, since when, and that 2rain does not look after it. **The app's own words stand apart and last**, and only for whoever may read all of the lists it names.
- **The yes is to what was read.** If a record, a price or the design moved meanwhile, nothing is done and the page is shown again. Tried with two questions about one record, and with a price that changed between the page and the yes.
- By hand only: an assistant or a scheduled run is refused in the database, however much it may do. An assistant may show the question.
- **A no** keeps its reason with you. The app reads "declined".
- **History:** "Ona Marsh, asked by the app Yard Planner". What an app did alone now reads "The app Yard Planner" there; before, it read "Automatic".

## 3. When it can no longer be answered
The app is turned off, ended or has no key left (and then also not when it is on again), the key it was asked with was ended at once, it may not ask this any more, the act was changed in the design, or 30 days are over. The first is written down at once. The others are worked out whenever somebody looks, so nothing has to run at night.

## 4. For the reader: three things to look at
1. **One rule of ours got an exception.** Until now nothing an app did could be saved without its audit row (`request-context.ts`). A question changes no record, and its row says who asked what and when. So for an app, and for no one else, a transaction that wrote only `workflow_proposals` and the mark on its own call may be saved. With any other table beside them it is refused as before. If you would rather have an audit row for each question, say so: it is one insert.
2. **Lapsed is mostly worked out, not stored.** An act that is taken from the role and given back lets an old question count again, as long as it is not 30 days old. The owner signed both times.
3. **The join with ASK-PERSON-1.** Both packets change the same table alike: key, loosened columns, `asked_by`, `until_at`, the CHECK by kind. Whoever comes second leaves out what is there and carries one CHECK with all three kinds.

## 5. Found while building, in slices that are closed already
The architecture tests had not been run whole since 1c. Six answers were missing and are given here:
- **A choice of a role that nobody signed was deleted (1c).** This product deletes nothing. It is written over now, as another choice, so a page that showed the old one still signs nothing.
- The table of what apps did, for Undo (slice 2); how the function that writes stands to stages and posting rules (slice 2); words for six refusals (slices 2 and 3).
- Six long tests shared a run with others and went over its time. Each has its own now. No limit was raised.
- Two controls of other packets pointed at lines that changed here; they point at them again and were run.

## 6. Not in this slice
Acting for a signed-in person (slice 7 of DOOR-1). Notices to apps (slice 3 of DOOR-1). **DOOR-LOCKS-1**, the named locks: a packet of its own before the door faces the internet.
**Not tried:** a customer's real design; an app that asks for a button which makes a record from another one.

## 7. After the read of bccdf71e3a
**No new right, login or table.** New for no login: the helpers `program_named_fields` and `program_act_lines_theirs`; one column (`asked_with`), one index.
- **S4-1.** "It makes" begins with every link, and a field that holds the ID of a record shows that record's name, as this person reads it and as a link to its page; all of it above the app's words. A change shows both names, before and after, and a link that an act changes is a row like a field. The same for a record that an act makes from another one, also of a workflow. The names and IDs are in what the yes is given to: a renamed record is read again.
- **A record the person may not open:** the review says which field names it, and there is no yes. For a workflow's proposal it is said in the row, and the yes is as it was: what a workflow read is asked of the person already.
- **Which fields those are** the design says: whatever shows or asks a field with a `reference`, and the storage plan of what stock is kept by. No field is known by its name. It costs the database about 45 ms for each question. The pages (`fieldsNamingRecords`) and the database (`program_named_fields`) read the same, and a test compares the two on the running design. **A field whose design does not say so** shows its ID with the words that nobody says of what; on ours that is for example the location of a goods receipt.
- **An ID in a field** is looked up when asked, as a link is: there, of this company or shared, of a list the app may read. So an app that asks for orders needs to read contacts too. The page for programmers shows "(an id)" there.
- **Keys.** An ask keeps the key it came with. A key ended at once, also by a new one, takes its open asks along; one that runs out by a planned change leaves them.
- **A move that got an approval later:** the old ask lapses, since the act became another, and a new one moves nothing past the approval.
- Not changed: what a workflow asks a yes for and then does itself (`requestApproval`) still shows IDs as before.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On PostgreSQL: `program-app-ask` 14 steps (new, by real go-lives, HTTP and the pages), `program-door` 24, `program-app-told` 4, `program-app-do` 13, `program-app-acts` 4, `program-app-rights` 8, `connection-core` 58 tests; beside it `workflow-proposals` 10, `-told` 10, `-kept` 4, `workflow-told-doors` 6, `workflow-words-kept` 3, `role-reads-approvals` 10, `change-history` 7: all pass.
- **Eight controls, each red and restored:** an assistant says yes; an ask outlives its app; another act by now; a list it may not read; asks without end; other content under the same key; a question opens the table; a yes to what was not read. Run again because their lines moved: `door-1-every-table-refuses-it`, and of other packets `code-flow-told-by-right` and `daily-step-audited-writes-only`.
- The architecture tests, whole, but for the four that need Docker and `test-lock-observability`, which does not end here. The 53 unit files that name what this branch touches; one of them held one more missing answer, of the Undo of slice 3.
- A list with 100 questions: 1.8 s here, with three other test runs on the same four cores. Each row is asked for its reader, as a workflow's is.
- Types, eslint, prettier, `regen-shared --check`, schema check, `check-expected-red`: green. The full run is GitHub's.
