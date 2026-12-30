# SAY-ENTRY-1: say it, and it is booked

Status: BUILT
CI tier: pull request
Branch `packet/SAY-ENTRY-1` from `packet/BOOKS-HANDS-1`; its accepted head e012b682fb is merged. Critical by content: money. **No migration, no grant, no new right.** 0432 is not used. Design read: `claude/review-SAY-ENTRY-1-design`, six musts and thirteen rulings, all built.

## For the owner
- One sentence is enough to divide an amount, to spread a cost over months, to take a journal back, or to repeat it every month. The entries equal a person's clicks to the cent.
- **Stricter than today:** a journal by hand always waits for a yes, also in a chat that goes on by itself and for an AI employee whose owner lets it book. What a person says is no proof of its own. Drafts are still made without one.
- **Closed behind the real sign-in** until your yes: dividing, and the two acts. Open in the local demo.
- People get one more act for a button of their own: "Repeat this journal", where the company added journals that repeat.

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
- **Which one:** only the number, the amount or the whole memo decides. "Of that day" is dated or posted that day. Asked once in a chat, then their answer is taken, and the card names the others too.
- **Marked on the card, also at the Post:** an amount that came from no words of the person, no record and no division; an account that nobody named. A record that the assistant wrote itself in this chat, also by a job over many records, is no source, however many it read since.
- **Refused before anything is written:** shares that are not 100 %, amounts that are not the whole, unequal sides, an account that is not there (with the nearest), another currency. All that is missing is named at once.
- The Post of a journal is a plan of its own. Its card names each account by number and name, the day with its weekday, and whether it is still to come; an account number that was given to another account since is refused.
- A long plan is told to the assistant in short: before, more than about 15 steps cut its own number off.

## Tests ("done when")
`say-entry` (the four sentences beside a person's entries, refusals, rights, another company), `say-entry-limits` (limits, history, marks, stopped on its way, the button), `say-entry-spread` (both ways on a bill type made up there), `staff-chat` (closed behind the sign-in: neither the tools nor the prompt say it, and both are refused), `divide-amount`, `said-entry`, `assistant-acts`.

## Changed in tests of others
- `books-hands`: an uneven journal is refused when it is planned; the refusal of the books is now tried on one written by hand.
- `design-writes`, `step-buttons`, `g16-linked-reads-s2`: three lists of every act and every reader of the history now name `repeat` and the search for journals posted on a day (it takes their IDs, no value; asserted).
- `books-hands-answers` and its walk: 14 done, 15 a person's, 47 not yet, of 76 acts.
- `company-rule-pins.json`: `targets` moved by the 19 bytes `"byAssistant":true,`. Both texts were printed; without the mark they are the same bytes. Prompt, schemas and words did not move.

## Controls (`test/evidence/SAY-ENTRY-1.expected-red.json`)
`se1-cent-lost`, `se1-share-not-whole`, `se1-two-on-a-day`, `se1-word-is-proof`, `se1-act-not-listed`, `se1-other-reading`, `se1-limit-not-told`, `se1-cost-twice`, `se1-own-sum-unmarked`, `se1-own-word-forgotten`: each red for its declared reason and restored.

## Limits
- Not by the assistant: changing or stopping a repeat (its page does it), another rhythm than the month, the other 47 acts.
- Who may not read the books is told of a wrong account by the ledger at the Post, and sees numbers without names. More than 500 accounts: the same.
- Whether a journal rests on a bill is known where the bill is in the plan, was made in this chat, or is named (`paper`). Else the assistant has to look for it: it is told to.
- After a restart in the middle of a group each step is told, but not summed up by month.
- Of one day at most 50 journals are looked at.
- The mark takes a bare account number on a linked record as named, where BOOKS-HANDS-1 asks. A mark only: the journal waits for a yes either way.

## Gates
All on the tree with `packet/BOOKS-HANDS-1` e012b682fb merged, in the lane. No run on GitHub.
- **Database, green:** `say-entry`, `say-entry-limits`, `say-entry-spread`, `staff-chat`, `books-hands`, `books-hands-choices`, `books-hands-walk`, `books-gaps-journals`, `books-gaps-money`, `repeating-journals`, `repeating-journals-run`, `ai-five-together`, `agent-limits-amount`, `agent-run-worker`, `workflow-proposals-clicks`, `bulk-agent`.
- **Unit, architecture and integration, green:** 404 files (every one that reaches the assistant's code, or reaches the catalogue of acts and names acts, journals or the assistant; all of `test/architecture`). `module-press-law` is green: `divide.ts` takes the months by its own running total and imports nothing from the domain; the figures did not move. Four reds were this branch's own and are cured: the three lists above, and a stand-in in `agent-run-talk`.
- **Red here for the machine, not the code:** `repository-hygiene` 1 and `dependency-boundaries` 3 want `docker ps`, which the stand-in has not; `test-lock-observability` 2 shut a folder to its user, and the user here is root. They need the full run on GitHub.
- Both type projects, eslint and prettier on the touched files, `regen-shared --check`, `check-records.sh` (reports, none about this record).
- **Controls:** all ten red for their declared reason and restored on this tree; `se1-own-word-forgotten` is new, and `se1-cent-lost` now turns the months red too.
- **Not run:** the unit files that reach this change only through the wiring of the runtime and name nothing of it; the full run of the batch has them. No model was asked.

## Test it yourself
In the demo, in a company with a bank account and accounts "Shop" and "Office", say: "Rent 850.00 from the bank, 60 % shop, 40 % office". Read 510.00 and 340.00 on the card, say yes, then "Post it". Post a second journal dated the same day and say "Take back the one from today": it names both. Say the amount of one, and read which one stays.
