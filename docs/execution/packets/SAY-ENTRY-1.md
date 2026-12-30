# SAY-ENTRY-1: say it, and it is booked

Status: STOP (paused on the owner's order; the account changes)
CI tier: pull request
Branch `packet/SAY-ENTRY-1` from `packet/BOOKS-HANDS-1`; its head 77ebf9473 (CODE FINAL AGAIN) is merged. Critical by content: money. **No migration, no grant, no new right.** 0432 is not used. Design read: `claude/review-SAY-ENTRY-1-design`, six musts and thirteen rulings, all built.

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
- **Marked on the card, also at the Post:** an amount that came from no words of the person, no record and no division; an account that nobody named. A record that the assistant wrote itself is no source.
- **Refused before anything is written:** shares that are not 100 %, amounts that are not the whole, unequal sides, an account that is not there (with the nearest), another currency. All that is missing is named at once.
- The Post of a journal is a plan of its own. Its card names each account by number and name, the day with its weekday, and whether it is still to come; an account number that was given to another account since is refused.
- A long plan is told to the assistant in short: before, more than about 15 steps cut its own number off.

## Tests ("done when")
`say-entry` (the four sentences beside a person's entries, refusals, rights, another company), `say-entry-limits` (limits, history, marks, stopped on its way, the button), `say-entry-spread` (both ways on a bill type made up there), `staff-chat` (closed behind the sign-in: neither the tools nor the prompt say it, and both are refused), `divide-amount`, `said-entry`, `assistant-acts`.

## Changed in tests of others
- `books-hands`: an uneven journal is refused when it is planned; the refusal of the books is now tried on one written by hand.
- `books-hands-answers` and its walk: 14 done, 15 a person's, 47 not yet, of 76 acts.
- `company-rule-pins.json`: `targets` moved by the 19 bytes `"byAssistant":true,`. Both texts were printed; without the mark they are the same bytes. Prompt, schemas and words did not move.

## Controls (`test/evidence/SAY-ENTRY-1.expected-red.json`)
`se1-cent-lost`, `se1-share-not-whole`, `se1-two-on-a-day`, `se1-word-is-proof`, `se1-act-not-listed`, `se1-other-reading`, `se1-limit-not-told`, `se1-cost-twice`, `se1-own-sum-unmarked`: each red for its declared reason and restored.

## Limits
- Not by the assistant: changing or stopping a repeat (its page does it), another rhythm than the month, the other 47 acts.
- Who may not read the books is told of a wrong account by the ledger at the Post, and sees numbers without names. More than 500 accounts: the same.
- Whether a journal rests on a bill is known where the bill is in the plan, was made in this chat, or is named (`paper`). Else the assistant has to look for it: it is told to.
- After a restart in the middle of a group each step is told, but not summed up by month.
- Of one day at most 50 journals are looked at.

## Gates
**PAUSED, 30 December 05:50 UTC, for whoever takes over.** All is written; nothing is half done. Main tree and branch are the same.
- **Green on the merged tree** (database): `say-entry` 10, `say-entry-limits` 12, `say-entry-spread` 5, `staff-chat` 1, `books-hands` 1, `books-hands-choices` 11, `books-hands-walk` 44, `books-gaps-journals` 6, `books-gaps-money` 7, `repeating-journals` 15, `repeating-journals-run` 14, `ai-five-together` 7, `agent-limits-amount` 29, `agent-run-worker` 25.
- **Green besides:** `divide-amount`, `said-entry`, `assistant-acts` 13; both type projects, eslint and `check-expected-red` before the last commit (tests, pin and record only); `regen-shared --check` on it. All nine controls red and restored, and `bh1-account-picked`.
- **RED, mine, not cured:** `test/architecture/module-press-law` (2): `packages/operations-agent/src/divide.ts` imports `spreadEqualPeriods` from `packages/domain`, which generic code may not. Never raise the baseline.
- **Red for want of history or setting here, not of the code:** `ci-checkout` 2 (shallow clone). `customization` 1 ran before commit 7900ebd04 was fetched; `change-kind-descriptors` and `customization-board` are green since it was. Two assistant files were red without the stand-in for Docker and are green with it.
- **Not run:** about 155 of the 277 unit files that can reach the change (stopped on the order; 116 were green), `test/unit/customization` again, the three architecture files that want Docker, integration, `check-records.sh`. No model was asked.
- **Next step:** in `divide.ts` take the months by the running total that `overParts` has already (shares of 1 each, the day by `dayInMonth(monthsOn(...))`) and drop the import; the figures of `divide-amount` stay. Run `divide-amount`, `module-press-law`, `say-entry`, `say-entry-spread`, `se1-cent-lost`, then the unit files left. Then `Status: BUILT` and `CODE FINAL SAY-ENTRY-1`.
- **Setting:** `PATH=/tmp/fakebin:$PATH`, `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, Node 22.22.2; `git fetch --depth=1 origin` 9853af4f7572fb457c98063e121c554686a9cd99 and 7900ebd0448cc81699dbb61e5060ee16d841d7e8.

## Test it yourself
In the demo, in a company with a bank account and accounts "Shop" and "Office", say: "Rent 850.00 from the bank, 60 % shop, 40 % office". Read 510.00 and 340.00 on the card, say yes, then "Post it". Post a second journal dated the same day and say "Take back the one from today": it names both. Say the amount of one, and read which one stays.
