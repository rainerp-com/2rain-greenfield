# CHAT-BLOCK-1: a talk, a list of what runs and a list of tasks, as general blocks

Status: BUILT, all five slices; joined with PAGES-1 and AI-BASE-1. The full CI has not run on it
CI tier: pull request
Branch `packet/CHAT-BLOCK-1`, joined with `packet/AI-BASE-1` at 62ef5e1a36 (accepted) and `packet/PAGES-1` at c563d73d57. Migrations 0490 to 0493 are not used. Readers 295 (rows by their form) and 296 (a page at the side) are provisional. Design accepted at be9f489e1 with six points (section 12).

**GRANTS FOR THE OWNER: none.** No table, function, role or right. The real sign-in stays closed as it is.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The part that shows rows of any source (RECORD-PARTS-1, "What the system knows") and the parts of a role's first page, each widened by three ways to show rows: as a talk, by where they stand, and to tick off. Yes: by hand and by talking, on a page of its own, on types it made itself. The panel at the right becomes a place that holds such parts. `assistant-panel.ts` is gone, and its exception of 17 November 2026 is struck from the skill.

## 1. What is there already (read, 29 December)
| Wanted | There today | So |
|---|---|---|
| Rows of any source on a page | a part of a record page: `RecordPartEntry` with `show: sentence, table, figures` | **widened** by `talk`, `standing`, `ticks` |
| Parts on a role's page | `firstPages`; PAGES-1 makes them any number of own pages, with one list of parts (`page-parts.ts`) | **one kind more**, `known`: the same entry |
| A list of what runs, with Stop | a List over a source with a button on the row. On `packet/PAGES-1` the workflow runs have it (`WORKFLOW_RUNS_SOURCE`, `stopRun`) | the List stays the block for a whole page. `standing` is its short form inside a part, over the same source |
| A talk between colleagues on a record | the work log: who, when, words, one act to add, never changed. **There are no messages on records yet**: migration 0063 has threads and 0066 the inbox, but no table for a message, and no login may write one | the talk works over the work log. Messages fit when their own store is there; I build none |
| Tasks | `task-list.ts`, drawn only in the panel | a source with the form `ticks` |

No second list block, no second page block, no new kind of change.

## 2. The catalogue is widened, for all
`engine-sources.ts` says what can be listed. A source may now also say which FORM its rows have, by naming its own columns:

| Form | The columns it names | What a person may do there, if the source takes it |
|---|---|---|
| `talk` | which talk, who, when, the words, what kind of entry | say, answer a question, undo the last thing, name |
| `standing` | the name, the group it stands in, what it does now, since when, which talk opens from it | open, stop, stop all |
| `ticks` | the title, a note, how it stands | add, tick, open again, drop, reorder |

- **The kinds of entry are closed**: `mine`, `other`, `between` (from another talk, with its sender), `question` (what would be done, with yes and no), `done` (what was done, with its link and Undo), `trouble`. A source that has another kind says it as `other`.
- **What can be done** (`form-acts.ts`, beside `step-catalog.ts`): each act once, with what it does, its refusals in words, and what a second press does. An act there is done at the press, without a page to review, because it changes only the talk or the list itself. Whatever changes a record goes through the gateway, as today. **A yes is given to a question whose fingerprint was shown**; another fingerprint is refused.
- **The door.** Any source with a form is live through one general door (`live-door.ts`), without a line of its own: its rows come from the source's own reader with the rights of who looks, at every request; a row is acted on only by who was given it. It holds nothing open: the page asks again every few seconds. An engine whose news cannot wait brings a door of its own with the same answers, as the AI's chats do.
- A block takes the source's ID out of the design, asks the catalogue for its form, and draws by the form alone. It names no engine. A test reads the files of the blocks for that.

What fits without more work here: imports, bulk changes (BULK-1) and workflow runs, once their own lanes name the columns of `standing`.

## 3. What a person reads and presses
**Talk.** The words in order, live; what was done with its link and Undo; a question as a card with Yes and No; a box that always takes a message, also while work goes on; Stop. What was typed and not sent stays with its own talk. A message of another talk stands with its sender and is never shown as the person's. A talk that cannot be written in has no box and says why.
**Standing.** Groups in a fixed order: Needs you, Working, Resting, Done. Stop on each that works, Stop all for those alone, a search from nine rows on, a group folded after eight. Up and down go from row to row. A press opens the row's talk in the talk part of the same page; where there is none, in the panel at the right; a row without a talk is only read.
**Ticks.** Add, tick, move up and down, drop, open again. What is over is folded away.
**On the same page they belong together by the source, not by the page**: a talk, and the list whose rows open that talk.
**The panel at the right** holds the three parts. Until a company arranges it, `side-place-defaults.ts` says which ones, as data, as `record-part-defaults.ts` does for a record page. What is the place's own: open and close, its width, full width, one thing at a time where it is narrow, the button in the top bar with the number of rows that need an answer.
**The AI's panel is the same for the person as before**: section "Chats, as in Claude Code" of `AI-BASE-1.md` holds word for word, and its browser specs are the proof.

## 4. Who sees whose talk, also on a shared page
**Everybody sees only their own.** The AI's three sources say `rows: 'mine'`: the reader takes the person from the session, never from the page, the address or the design.
- A chat part on a page of ten people shows ten different things. Nobody sees that others have chats, nor how many. The owner of the business is no exception.
- An address or a number of somebody else's talk answers as one that is not there.
- In another company the same person has other chats: the company of the page counts.
- The work log is not `mine`: it is seen by whoever may read that log on that record, as today.

The other answer, a chat shared by a team, needs its own rule for whose rights its deeds have. It is not built.

## 5. In Customize, by hand and by talking
- On a record page: "What the system knows" offers a source with a form, and for it the way to show it. On a role's first page: "Talk: ...", "What runs: ...", "Tasks: ...". Both forms, and the assistant's two draft kinds for them, take their choices from the same list, so no new kind is needed and the first call to the assistant hardly grows (its test is green; the limit is 16,384 bytes).
- On a record page named by the company, put in its order, changed and taken off like every other part. On a role's page a part carries the name of its source, as lists there do.
- If a source goes away its part is idle and says nothing. **Customize offers a form only where a door of this server serves it** (`offered-forms.ts`), by hand and to the assistant; what stands on a page stays, to be moved or taken off. **Behind the real sign-in** nothing is served on a page, so nothing is offered; and nobody there can get such a part approved, because placing a part (`kind=placePart`) and changing a role's first page are both closed for a signed-in store (`staff-review-kinds.ts`).
- The panel itself is one more page of the form PAGES-1 has: section 17.

## 6. Every refusal, in words
| When | Words |
|---|---|
| A form that the source does not have | "“X” cannot be shown as a talk." |
| The same source twice on a page | "Choose each part once." |
| Nothing written, or too long | "Write something, at most 4,000 letters." |
| The talk is over | "This chat has done its part and is finished. Go on in the chat that opened it." |
| The question was answered, or is another by now | "This was answered already, or it changed. Look at it again." |
| No company on the page | the sentence of today |
| The talk is gone, or somebody else's | an empty talk, without a reason |
| The right is missing, or ended while the page was open | "Not shown to you.", never "nothing here" |
| The list changed in the same moment | the sentence of today |
| It cannot be read now | "Reconnecting", and it goes on trying |
| Not opened for this company | the part is not there |

## 7. Two at once, once only, undo, a new design
- **Once only:** a new talk has its number from the page, so the same first word sent twice begins one. A yes counts once. The rest is as in `AI-BASE-1.md`.
- **Two windows of one person** show the same; a card settled in one goes dead in the other.
- **Undo of a design:** take the part off, or roll the release back. No talk is lost: it is not kept in the design.
- **The design changes while somebody talks:** the talk goes on. After the next reading the page shows what it holds then.
- An older program refuses a design with one of the new ways to show rows (one reader number).

## 8. What is stored, what it costs
Stored: the way to show rows, one word more in a part, and one kind of part more on a first page. Nothing about who looked.
A page holds one open connection for its one open talk, none while it is hidden, and reads its lists again every 2.5 seconds while something runs, every 15 while the panel is shut. A talk shows its newest 200, says that there are older ones and gives 200 more at each press; a list shows its first 200 and says so. The size of the business does not matter: only the person's own rows are read. The script and styles are served only on pages that hold such a part.

## 10. Left out
Messages between colleagues (no store), a team's chat, erasing a chat, files in a talk, talks for people outside, imports as a source, the real sign-in: there the single talk of today is drawn by the same block, and nothing is opened.

## 11. Built, and the proof
`test/postgres/live-parts.test.ts`, in Chromium, on a made-up type with a made-up engine: the radio of a mooring put on its page as a talk by clicking, and taken off; two people in it, each word with who said it, markup shown as text; a role's page with pumps to stop, errands to tick and the chats of the AI. `work-log-talk.test.ts`: the second engine, a work log. `test/architecture/live-parts.test.ts`: no block names an engine. `test/unit/live-parts.test.ts`: the refusals, both forms and both draft kinds.
The specs `assistant-chats` and `assistant-panel` pass, changed in selectors only.

## 12. The six points of the orchestrator
| Point | Where it is held |
|---|---|
| a. `mine` cannot be loosened | it stands in the source; every design, form and draft that says more is refused (unit) |
| b. Reading again is no activity | a sign-in lives on by two marks of a request; a talk sends neither (architecture) |
| c. No database connection while it waits; a limit | 8 live talks for a person, 400 for a server; one more is told how the talk stands and asks again (PostgreSQL) |
| d. Words are text | no way to markup in the script; every address goes through one look: a page of ours, or no link |
| e. A waiting question when the talk is off the panel | **It cannot be taken off yet, and Customize says why.** The list "Waits for a yes" (`northstar.approvals:source.waiting`) holds requests of the engine of approvals; what the AI asks stands in its own runs and is no row there. The rule goes by the form (`talksThatAsk`: a talk that takes an answer), not by a name |
| f. Second company, right that ends | both shown nothing at the next reading (PostgreSQL) |

## 13. Where the design was wrong
- **The AI's chats cannot be a List on a page of their own.** A list takes its company from the query of a list, and a person's own chats have none. They stand in parts only.
- `takeBack` and `move` were acts of `STEP_CATALOG` already; the test for one catalogue found it. They are `undoLast` and `reorder`.
- A part whose engine is gone stopped every later change of the design. It rests now, as on a record page.
- Pictures found what tests had passed: the list beside a talk was hidden on a page. The tests read only what is seen now.

## 14. Gates, on the joined tree
Green: types, eslint and prettier on what changed, `regen-shared --check`, `check-expected-red.sh`; 26 of 27 chosen unit, architecture and agent files; on PostgreSQL the two new files, `staff-chat-browser`, `staff-chat-deployed`, `first-page-clicks`; the browser specs above and `planner-map`. Before the last join only: `staff-chat`, `staff-assistant-spending`, `agent-run-worker`, `ai-limits-button`, `record-parts-rights`, `-clicks`, `-made-up`, the browser spec `meta-sales`.
**Red, and not of this lane:** `test/unit/merge-points-at.test.ts`, the tables of AI-BASE-1 have no answer there yet; the same on its branch alone.
**Not run:** the whole unit, architecture and PostgreSQL suites, `look.composed-application`. No scripted model drafted such a part from a sentence: the member it would write is tested. No screen reader. No control was added: nothing here writes money, stock or a right.

## 15. The cures of the read (REVISE at a3f85ee63), to read as a3f85ee63..8c69f4f071
| Point | Now | Seen by |
|---|---|---|
| B1 | A talk is asked for its last 200 (`last` in `engine-source-list.ts`), "Show older" gives those before; the page sends the ID of the last row it has. What a person may not see all of, and what a company's program worked out, is said in the words of the other blocks | `live-parts.test.ts`: 201 and 230 calls, one added while the page is open, older ones by the keyboard, her own word once; `work-log-talk.test.ts`: 230 entries of a real log, the 228th is there |
| 1 | The door asks at every request that the record opens for this person (`recordReadState`), refuses an act that names no row (`row` in `form-acts.ts`) and a `before` that was not given | PostgreSQL, with an engine that trusts what it gets |
| 2 | A half may write only to tables named in the test; none is | architecture |
| 3 | A draft is kept with the record, or the company, it is about | PostgreSQL |
| 4 | The general door takes only a source whose engine has a reader (`givesRows`); without a model the AI's parts are absent | unit |
| 5, 6, 7 | No link with a control character; `undoLast` says that the gateway puts a record back; the right test is named | architecture |
| 8 | Customize offers only what is served, see section 5 | unit |

`staff-review-kinds` was red since the first slice: the three ways to show rows had no answer there. They stand as the other three do: they are said inside `placePart`, which is closed whole. The whole architecture suite showed two more of ours: no coverage decision for `firstPages[].parts[].show` (now `decisions/CHAT-BLOCK-1.json`) and shard numbers with a gap (now 851 and 852).

**Gates of the cures** (Node 22.22.2, PostgreSQL 16, the machine's Chromium). Green: types; eslint and prettier on what changed; `regen-shared --check`; `check-expected-red.sh`; PostgreSQL `live-parts` 13, `work-log-talk` 1, `first-page-clicks` 5, `record-parts-clicks` 1, `record-parts-rights` 5, `staff-chat-browser` 1, `staff-chat-deployed` 1; browser specs `look` 1, `assistant-panel` 2, `assistant-chats` 2; 13 unit and agent files that walk every source, part or change kind (188). The whole `test/architecture`: red are only the five that need a real Docker (`repository-hygiene` "matrix lock and legacy-process waits", `test-lock-observability` "the matrix refuses to run when it cannot record its lease", `dependency-boundaries` three of the "matrix" guard). **Not run:** the whole unit and PostgreSQL suites.
**Reader's note for engines:** a list that takes `reorder` needs an order of its own, else it stands by the row's ID.

**Second read (REVISE at 1272954523), cured first in slice 5.** "Show older" was dead after the first press where there was more: the box is made anew. `live-parts.test.ts`: 430 calls, two presses by the keyboard. Its small points: the unit test asks the real door; what is offered to the assistant after an earlier change goes by the door too; and a **note for engines**: a talk needs an order in which a new row comes last (`source-forms.ts`).

## 16. The join
| Asked for | Now | Test |
|---|---|---|
| `known` in `page-parts.ts`, staff only | with its spelling and schema; `formSourcesOnPages` tells of first and own pages alike, for the readers and the engines in use | `own-page` (each kind by name, and that the outside door refuses it), `live-parts` |
| A live part stays at every reading | by a sign of what the page draws: the same sign, the same node, also when the whole block is exchanged. `place()` gives back how it ends: connection, timers, listeners | `side-page-clicks`: words not sent, the running answer and the keyboard outlive a press on a list and an exchange; a part that is gone asks no more, and one that comes begins |
| Turns with the record at the side | the place sends `northstar-side-open` | `own-pages-clicks` |
| Where the person is | `data-page-tells`: the page and its company, or the record beside it; and what the page is called, which the AI is told | `side-page-clicks`: "the AI knows the page" |
| What a talk changed | `northstar-changed`, never for what was done before the page was opened | `own-pages-clicks` |
| `follows` (AI-BASE-1) | sent with each `list` for the talk on the screen, never by a place that is shut or a page nobody sees | `side-page-clicks`: open, out of sight, shut |
| Every reason on the card | the sum of the amounts stands there | the same test |
| "Untold", "elsewhere", "reaches back" | said by the door in the words of the lists | `live-parts` for the last; no source with a form has the other two yet |

**Names:** the three marks of PAGES-1 had the assistant in their names, and a block names no engine: `northstar-assistant-open`, `northstar-assistant-did` and `data-assistant-page` are `northstar-side-open`, `northstar-changed` and `data-page-tells`. Tests of PAGES-1 changed in names only.
**Not in a frame:** a record beside a page has no live part; "Open it in the whole window" shows them.
Migrations 0398 and 0399 of AI-BASE-1 are word for word as they are there. They stood here as 0403 and 0404 (0408 and 0409 since AI-JOIN-1), because PAGES-1 brings a 0398 and a 0399 of its own; both database pictures made anew are the same. The control `ba2-right-of-the-answer` quotes the joined line. `workflow-record-created-approval` (two red types), `kept-at-change` and `customization-validation-record-button` are as in batch 286. **Red on PAGES-1's own tip c563d73d57, cured here:** `own-pages`, "a list that finds the one exact record": its last test makes two clients, and the older one counted the rows of the list after its own. Left for ASK-PERSON-1: its cards "Asked" and "Answer of" go into `live-parts-client.ts`.

## 17. Slice 5: a company arranges the panel, to read as 1272954523..f322091276
**Which blocks, and can a company do it without us?** The page form of PAGES-1, by hand and by talking; no second form, no new kind of change. `ownPages` has one word more, `side`.
- **For each role one panel**, with its name in the top bar. Who has several such roles has the one whose name comes first. In another company the roles held there count.
- **Any part of an own page may stand in it.** The talk, its list and its tasks stay together as today; the rest stands above and below in the company's order. A list shows its first rows. Not offered, and the form says why: a view that a program of the company draws, for it has a width of its own.
- **Nothing arranged:** the panel is as it was, to the byte, and no statement more is asked (`side-page` unit; the design alone is looked at).
- **Emptied** ("Nothing"): no panel and no button, said before the yes. Today point e refuses it, because the AI's talk has to stay; it opens by itself once no talk asks for a yes in itself alone.
- **Every chat can be reached.** Where a talk stands without the list of its talks, in the panel or on a page, it offers "Other chats" itself, with the number that need an answer; the list opens in its place, and what runs is stopped there. It goes by the form (`others` in `servedBy`: a door with many talks, and the list whose rows open them), for any source. The button in the top bar has the number too.
- The sentences of the door write a day as the pages do ("from Oct 1, 2026 on").
- What the server draws is asked for when the panel is open, for the company of the page and with the person's rights, and again when a talk changed something.
- **A release while somebody writes:** the words stay, also after the page is loaded again.
- **Behind the real sign-in** nothing opens: the change kind is closed there, and a server whose doors serve the panel alone draws it as it comes.
**Tests by clicking:** `test/postgres/side-page-clicks.test.ts`, on a made-up type and engine: a list above the talk, two roles, two companies, 390 px, the keyboard, by hand and by talking, and a closed chat that asks for a yes, found and answered by the keyboard at 390 px in the panel with the talk alone. Pictures: `claude/ai-base-pictures`, `pictures/panel/`.
**Seen, and not of this lane:** the form of own pages (PAGES-1) is long with eight empty texts and up to twelve times "Nothing"; it should show what is filled and one "Add".
**For the read (Critical path):** `general-blocks.baseline.json` has two lines more under `general`: the address of a panel, and the page it stands beside. The panel is a design a company makes, changes and takes off.

**Gates of slice 5** (Node 22.22.2, PostgreSQL 16, the machine's Chromium). Green on the last program code, 9666d1afe1, with AI-BASE-1 at 62ef5e1a36 in it; after it only tests, lists and this record changed:
- PostgreSQL: `side-page-clicks` 10, `live-parts` 13, `own-pages` 20, `own-pages-clicks` 19, `own-pages-talk` 3, `first-page-clicks` 5, `agent-limits-amount` 22, `ai-limits-button` 7, `record-parts-clicks` 1, `staff-chat-browser` 1, `work-log-talk` 1. Before "Other chats" and that merge: `first-page` 11, `kept-at-change` 13, `customization-validation-record-button` 2, `workflow-record-created-approval` 1, `staff-chat-deployed` 1, `agent-run-worker` 25.
- Browser specs: `assistant-chats` 2, `assistant-panel` 2, `look` 1, `planner-map` 3, `meta-sales` 2.
- Types, eslint and prettier on all that changed, `regen-shared --check`, `check-expected-red.sh`; the control `ba2-right-of-the-answer` red and green again. Both database pictures made anew: no difference.
- The unit files, in two runs (up to `part-pairs` at e69d14411a, before "Other chats"; the rest at 377b70b666), all but the `part-pairs`: what was red of ours is cured (coverage decision, list of readers, times of unit files, pinned words: only what this packet and the limit button touch moved).
- `test/architecture`, whole: what was red of ours is cured (the two lines above).

**Red on PAGES-1 alone too, cured on BATCH-286 by a5b7a30d7a, which changes a migration, so left:** `link-set-later` "only the listed doors", `role-shared-tables` "every table that names a record".
**For the orchestrator, they need a real Docker or a user who is not root:** `dependency-boundaries` three "matrix" tests, `repository-hygiene` "matrix lock and legacy-process waits", `test-lock-observability` "the matrix refuses to run" and "the wrapper refuses".
**Not run to the end:** the unit files `part-pairs` (a two-hour limit here cut them off, none red until then), `compile-perf`, the whole PostgreSQL suite, a screen reader. Times of 16 unit files were measured here, not on GitHub.

**Read of slice 5 (REVISE at a1e247e3d1), to read as 6df313f845..HEAD.** Cured: M1 and the first small point.
- **M1:** the panel's script passes over what stands inside the holder of another part, also for the list a talk brings along (`owns` in `live-parts-client.ts`). The styles for `data-show`, also on a wide panel, and those for one talk alone speak of `.side-body`.
- **Words not sent** in another engine's talk in the panel stay with the company of the page (`data-live-company`, told by whoever draws the page).
- **Test:** `side-page-clicks`, "parts of another engine above and below a talk that stands alone", at 390 px: pumps and a made-up logbook above, errands below. Without the cure it was red: a line of the logbook did not reach the logbook, and without the logbook "Other chats" said "Loading" for good. The fixture has one source more, "My logbook", a talk about the person alone.
- **Left as it is:** who has a role in one company only can see the panel as it comes until a page has named the company.
- **Gates** (Node 22.22.2, PostgreSQL 16, the machine's Chromium), green: types; eslint and prettier on what changed; `regen-shared --check`; `check-expected-red.sh`; PostgreSQL `side-page-clicks` 11, `live-parts` 13, `own-pages-clicks` 19, `first-page-clicks`, `staff-chat-browser`, `work-log-talk`; browser specs `assistant-chats` 2, `assistant-panel` 2; the unit, architecture and agent files that read these sources. **Not run:** the whole unit, architecture and PostgreSQL suites; the full CI.

**Test it yourself:** in the demo, Customize, "Arrange a form or record page", choose a page, add "A chat with the AI" and "My chats with the AI", make it live. Write in it, open the same page as the other person: it is empty for them. Then "A page of your own, or the first of a role", "The panel at the right, for a role": a name, your role, a list, "Talk: A chat with the AI"; make it live and open any page.
