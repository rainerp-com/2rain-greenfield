# SAY-ENTRY-1: say it, and it is booked

Status: BUILT
CI tier: pull request
Branch `packet/SAY-ENTRY-1` from `packet/BOOKS-HANDS-1`; its accepted head e012b682fb is merged. Critical by content: money. **No migration, no grant, no new right.** 0432 is not used. Design read: `claude/review-SAY-ENTRY-1-design`, six musts and thirteen rulings, all built. Code read at 6f0e18fdfe: REVISE, five musts; all five and shoulds 1 to 8, 10 and 11 are cured. Read again at bbd0fa340f: REVISE, one line; it is cured, with shoulds 1, 2, 4, 5, 7 and 8 of that read, and 3 and 6 stand under Limits. No new function, login, right or table.

## For the owner
- One sentence is enough to divide an amount, to spread a cost over months, to take a journal back, or to repeat it every month. The entries equal a person's clicks to the cent.
- **Stricter than today:** a journal by hand always waits for a yes, also in a chat that goes on by itself and for an AI employee whose owner lets it book. What a person says is no proof of its own. Drafts are still made without one.
- **Closed behind the real sign-in** until your yes: dividing, and the two acts. Open in the local demo.
- People get one more act for a button of their own: "Repeat this journal", where the company added journals that repeat.
- **New behind the real sign-in all the same**, all stricter or harmless: the assistant names a company's accounts to who may read its books; it refuses unequal sides and accounts that are not there; it marks on the card what it chose itself; it says everything that is missing at once; a journal by hand always waits for a yes, and is never posted by a job over many records; bill months beside such journals are refused.

**RULE ZERO.** Which blocks make this: two every type can use (dividing works on any decimal field, an act on any entry of the step catalogue) and one entry more, `repeat`. A company can build the same without us. The proof runs on types made up in the tests.

## What it does
| Said | Done |
|---|---|
| "Spread 18,000 of insurance over 12 months from April" | 12 times 1,500.00; 1,000.00 over 3 ends 333.33, 333.33, 333.34. On a bill whose line has the two fields: those, and the bill books its months. Without: a journal for each month. Both together are refused, or the cost would count twice |
| "Rent, 60 % shop, 40 % office" | 850.00 into 510.00 and 340.00 |
| "Take back the one from Tuesday" | the opposite, once, on the journal's own day. Two of that day: it asks, with number, day, words and amount of each. A closed month: it says so and names the first open day |
| "The same every month" | a repeat with its end; the last month is the one question |

## How
- **`divide.ts`:** a plan may hold a group (`each`, `steps`). It is written out before anything else looks at the plan; from there it is an ordinary plan. The floor of the running total, as 0294 books.
- **`assistant-acts.ts`:** an act is done by the engine behind the button: its `may`, `read` and `run`. The reading is held to one digest; another reading at the yes is refused. The mark `byAssistant` in the catalogue is the closed list: `turnBack` and `repeat`. No act is named in the session.
- **Limits:** an act tells every type it writes, its lines too, every operation it runs and its amount. "Never" and "ask first" are tried on the type, its lines, the step and the kind, in a kept chat and in the panel, also when they come between the card and the yes.
- **History:** the turn back stands there as the assistant's (`AGENT`).
- **Which one:** only the number, the amount or the whole memo decides; a number that is part of a day is no amount. "Of that day" is dated or posted that day, by the day their words name. Asked once in a chat, then their answer is taken, and the card names the others too.
- **Marked on the card, also at the Post:** an amount that came from no words of the person, no record and no division; an account that nobody named. A record that the assistant wrote itself in this chat, also by a job over many records, is no source, however many it read since. Nor are the words of a chat that opened this one.
- **A group proves only what it worked out:** its whole has to be said or stand on a record or on the named `paper`; shares that nobody said are marked; parts with amounts are looked at like any amount. What stands behind a step is kept with it (`PlanStep.divided`), also after a restart.
- **At the Post** each line is judged as it stands then, account and amount apart, by the last step that wrote it. What a person typed on a line of theirs, or over the assistant's figure, is not marked. Where nobody knows how a step ended, or a job wrote the line, it stays marked.
- **Months that nobody said** are marked as shares are; a number, "a year", "two years", "a quarter" or "from April to March" says them.
- **Many journals:** one Post for each, in one plan. A job over many records is refused whatever word stands beside it (`turn`), for its card shows none of it.
- **The cost twice:** refused in both orders, by one line or by all lines with months of one bill together, also where the months were filled in later; a bill or journal that cannot be read is said, never taken for one that is gone; once the journals are archived, or the months taken out again, the other way is open. A group over months without a bill says so on its card; beside lines that book their own months, the card names the lines without.
- **Refused before anything is written:** shares that are not 100 %, amounts that are not the whole, unequal sides, an account that is not there (with the nearest), another currency. All that is missing is named at once.
- The Post of a journal is a plan of its own. Its card names each account by number and name, the day with its weekday, and whether it is still to come; an account number that was given to another account since is refused.
- A long plan is told to the assistant in short: before, more than about 15 steps cut its own number off.

## Tests ("done when")
`say-entry` (the four sentences beside a person's entries, refusals, rights, another company), `say-entry-limits` (limits, history, marks, stopped on its way, the button), `say-entry-card` (what the yes is given to; an act whose answer was lost), `say-entry-spread` (both ways on a bill type made up there, and never both), `staff-chat` (closed behind the sign-in: neither the tools nor the prompt say it, and both are refused), `divide-amount`, `said-entry`, `assistant-acts`.

## Changed in tests of others
- `books-hands`: an uneven journal is refused when it is planned; the refusal of the books is now tried on one written by hand.
- `design-writes`, `step-buttons`, `g16-linked-reads-s2`: three lists of every act and every reader of the history now name `repeat` and the search for journals posted on a day (it takes their IDs, no value; asserted).
- `books-hands-answers` and its walk: 14 done, 15 a person's, 47 not yet, of 76 acts.
- `company-rule-pins.json`: `targets` moved by the 19 bytes `"byAssistant":true,`. Both texts were printed; without the mark they are the same bytes. Prompt, schemas and words did not move.

## Controls (`test/evidence/SAY-ENTRY-1.expected-red.json`)
`se1-cent-lost`, `se1-share-not-whole`, `se1-two-on-a-day`, `se1-word-is-proof`, `se1-act-not-listed`, `se1-other-reading`, `se1-limit-not-told`, `se1-cost-twice`, `se1-own-sum-unmarked`, `se1-own-word-forgotten`; from the first read `se1-posts-as-job`, `se1-invented-whole`, `se1-changed-line-unmarked`, `se1-opening-words`, `se1-cost-twice-later`, `se1-cost-twice-turned`, `se1-employee-books`; from the second read `se1-job-by-a-word`, `se1-typed-over-marked`, `se1-lines-apart`, `se1-unread-is-away`. Each was red for its declared reason and restored.

## Limits
- Not by the assistant: changing or stopping a repeat (its page does it), another rhythm than the month, the other 47 acts.
- Who may not read the books is told of a wrong account by the ledger at the Post, and sees numbers without names. More than 500 accounts: the same.
- Whether a journal rests on a bill is known where the bill is in the plan, was made in this chat, or is named (`paper`). Else the assistant has to look for it: it is told to.
- After a restart in the middle of a group each step is told, but not summed up by month.
- Of one day at most 50 journals are looked at.
- The marks read all numbers of a chat: 6,000 said once makes account 6000 "named", and "12 months" makes 12.00 "said". Words for equal parts ("evenly", "half") and for days are read in English only; in another language there is a mark too many, or the day is the one the journal is dated.
- The cost twice is seen by the amount of one bill line, or of all lines with months of one bill, not of some of them, and inside one chat: not where a job over many records filled in the months, nor for journals written one by one without a group, nor from a plan that a long chat no longer keeps (the last 20). A journal that was taken back still counts as there.
- Two costs of the same amount in one chat, one by journals and one by a bill: the second is refused whatever the person answers. Another chat, or the person's own hand, does it.
- Drafts that another chat wrote carry no mark when this one posts them: it never wrote their lines.
- Months said by two dates, or as words in another language, are marked though they were said.
- The mark takes a bare account number on a linked record as named, where BOOKS-HANDS-1 asks. A mark only: the journal waits for a yes either way.

## Gates
All in the lane, no run on GitHub.
**Last round (after bbd0fa340f), on its own code:**
- Database, green, 18 files: `say-entry` and its three others, `staff-chat`, `books-hands`, `-choices`, `-walk`, `books-gaps-journals`, `books-gaps-money`, `repeating-journals`, `-run`, `ai-five-together`, `agent-limits-amount`, `agent-run-worker`, `person-ask`, `workflow-proposals-clicks`, `bulk-agent`.
- Unit and architecture: all of `test/agent` and `test/architecture`, and the unit files that import the changed code: 69 files, 66 green.
- Red here for the machine: `repository-hygiene` 1 and `dependency-boundaries` 3 want `docker ps`, which the stand-in has not. `test-lock-observability` stops after its 14th test, as it did without these changes. These three need the full run on GitHub.
- Both type projects, eslint and prettier on the touched files, `regen-shared --check`, the manifest check of the controls.
- Controls, eleven run red and restored: the four new ones, the five whose lines moved or stand beside them (`se1-posts-as-job`, `se1-changed-line-unmarked`, `se1-cost-twice`, `-later`, `-turned`), and `se1-invented-whole`, `se1-own-sum-unmarked`. The other ten were red on bbd0fa340f; their lines did not change and they were not run again.
**Not run:** the files that reach this only through the wiring of the runtime; the full run of the batch has them. No model was asked.

## Test it yourself
In the demo, in a company with a bank account and accounts "Shop" and "Office", say: "Rent 850.00 from the bank, 60 % shop, 40 % office". Read 510.00 and 340.00 on the card, say yes, then "Post it". Post a second journal dated the same day and say "Take back the one from today": it names both. Say the amount of one, and read which one stays.
