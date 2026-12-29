# CHAT-BLOCK-1: a talk, a list of what runs and a list of tasks, as general blocks

Status: DESIGN
CI tier: pull request
Branch `packet/CHAT-BLOCK-1` from `packet/AI-BASE-1` d5528a8fe. Migrations 0490 to 0493 are kept free and, by this design, not used. Reader number provisional.

**GRANTS FOR THE OWNER: none.** No table, function, role or right. The real sign-in stays closed as it is.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The part that shows rows of any source (RECORD-PARTS-1, "What the system knows") and the parts of a role's first page, each widened by three ways to show rows: as a talk, by where they stand, and to tick off. Yes: by hand and by talking, on a page of its own, on types it made itself. The panel at the right becomes a place that holds such parts. The exception of 17 November 2026 for `assistant-panel.ts` is struck when that file draws nothing.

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
| `talk` | which talk, who, when, the words, what kind of entry | say, answer a question, take back, name, stop |
| `standing` | the name, the group it stands in, what it does now, since when, which talk opens from it | open, stop, stop all |
| `ticks` | the title, a note, how it stands, what it waits for, who has it | add, tick, open again, drop, move |

- **The kinds of entry are closed**: `mine`, `other`, `between` (from another talk, with its sender), `question` (what would be done, with yes and no), `done` (what was done, with its link and Undo), `trouble`. A source that has another kind says it as `other`.
- **What can be done** (`form-acts.ts`, beside `step-catalog.ts`): each act once, with what it does, its refusals in words, and what a second press does. An act there is done at the press, without a page to review, because it changes only the talk or the list itself. Whatever changes a record goes through the gateway, as today. **A yes is given to a question whose fingerprint was shown**; another fingerprint is refused.
- **The reading half** is registered by the provider, as every source's is. It may also say how news reaches a page (`follow`). A source that does not is read again every few seconds.
- A block takes the source's ID out of the design, asks the catalogue for its form, and draws by the form alone. It names no engine. A test reads the files of the blocks for that.

What fits without more work here: imports, bulk changes (BULK-1) and workflow runs, once their own lanes name the columns of `standing`.

## 3. What a person reads and presses
**Talk.** The words in order, live; what was done with its link and Undo; a question as a card with Yes and No; a box that always takes a message, also while work goes on; Stop. What was typed and not sent stays with its own talk. A message of another talk stands with its sender and is never shown as the person's. A talk that cannot be written in has no box and says why.
**Standing.** Groups in a fixed order: Needs you, Working, Resting, Done. Stop on each that works, Stop all for those alone, a search from nine rows on, a group folded after eight. Up and down go from row to row. A press opens the row's talk in the talk part of the same page; where there is none, on the row's own page; else it is only read.
**Ticks.** Add, tick, move up and down, drop, open again. What is over is folded away.
**On the same page they belong together by the source, not by the page**: a talk, and the list whose rows open that talk.
**The panel at the right** holds the three parts. Until a company arranges it, `side-place.ts` says which ones, as data, as `record-part-defaults.ts` does for a record page. What is the place's own: open and close, its width, full width, one thing at a time where it is narrow, the button in the top bar with the number of rows that need an answer.
**The AI's panel is the same for the person as before**: section "Chats, as in Claude Code" of `AI-BASE-1.md` holds word for word, and its browser specs are the proof.

## 4. Who sees whose talk, also on a shared page
**Everybody sees only their own.** The AI's three sources say `rows: 'mine'`: the reader takes the person from the session, never from the page, the address or the design.
- A chat part on a page of ten people shows ten different things. Nobody sees that others have chats, nor how many. The owner of the business is no exception.
- An address or a number of somebody else's talk answers as one that is not there.
- The preview in Customize shows the chats of who is looking.
- In another company the same person has other chats: the company of the page counts.
- A page printed or sent as a file has no talk on it.
- The work log is not `mine`: it is seen by whoever may read that log on that record, as today.

The other answer, a chat shared by a team, needs its own rule for whose rights its deeds have. It is not built.

## 5. In Customize, by hand and by talking
- On a record page: "What the system knows" offers a source with a form, and for it the way to show it. On a role's first page: "Talk: ...", "What runs: ...", "Tasks: ...". Both forms, and the assistant's two draft kinds for them, take their choices from the same list, so no new kind is needed and the first call to the assistant hardly grows (measured; the limit is 16,384 bytes).
- Named by the company, put in its order, changed and taken off like every other part.
- A source is offered only where the running program has it. If it goes away the part is idle and says nothing.
- The panel itself is arranged as one more page of a role, on PAGES-1's form. That waits for PAGES-1 and is the last slice.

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
A page holds one open connection for its one open talk, none while it is hidden, and reads its lists again every 2.5 seconds while something runs, every 15 while the panel is shut. Lists show the newest 200 and say so. The size of the business does not matter: only the person's own rows are read. The script and styles are served only on pages that hold such a part.

## 9. What fits PAGES-1, and is left to it
How the panel stands beside a record on one side; that it sends its page, company and record in place of the address; that the conversation is kept. The place asks one function for "where am I"; PAGES-1 fills it. The part kind `known` goes into its `page-parts.ts` at the join, for staff only.

## 10. Left out
Messages between colleagues (no store), a team's chat, erasing a chat, files in a talk, talks for people outside, imports as a source, the real sign-in: there the single talk of today is drawn by the same block, and nothing is opened.

## 11. Slices, and done when
1. The forms in the catalogue, and the AI's three sources. 2. The three parts and the place; `assistant-panel.ts` goes. 3. On record pages and first pages, by hand and by talking. 4. The work log as a talk. 5. The panel arranged by a company, after PAGES-1.
**Done when** `assistant-chats` and `assistant-panel` (browser) pass, changed in selectors only; `test/postgres/live-parts.test.ts` shows on a made-up type and a made-up source: set up, changed and taken off by hand and by the draft kinds, a colleague on the same page sees nothing of the first one's, a second company neither; no file of the blocks names an engine; the exception is struck from the skill.

## 12. Questions for the reader
1. Acts that are done at the press stand in `form-acts.ts` and not in `STEP_CATALOG`, where every entry has a review and a yes. Is that one catalogue in two files, or a fifth one?
2. `standing` as the short form of a List inside a part: right, or should the List itself learn it?
