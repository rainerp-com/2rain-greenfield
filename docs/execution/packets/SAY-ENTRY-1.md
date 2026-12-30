# SAY-ENTRY-1: say it, and it is booked

Status: DESIGN
CI tier: pull request
Branch `packet/SAY-ENTRY-1` from `packet/BOOKS-HANDS-1` 7ad5e5501 (its cures are merged when they are there). Critical by content: money. **No migration, no grant, no new right.** 0432 is not used.

**RULE ZERO.** Which blocks make this: two that every type can use, and one act more in the step catalogue. A company can build the same without us: the acts are buttons of Customize, and dividing works on any decimal field of any type. The proof runs on types made up in the test.

## What is there, what is missing
| A person | The assistant today | Missing |
|---|---|---|
| types a journal, marks it ready, posts it | the same, since BOOKS-HANDS-1 | nothing |
| spreads a bill's line over months (0294: "Cost from", "Number of months") | fills the same two fields | nothing: proven by a test |
| divides an amount over lines or months in their head | would have to add up itself | fixed code that divides |
| turns a journal back by a button (`turnBack`, 0402) | cannot | a way to do an act of the catalogue |
| repeats a journal (0310, 0363) on a page of its own | cannot | the same way, and an entry `repeat` in the catalogue |

## 1. An amount is divided by the host (`divide.ts`, pure)
A plan may hold a group: `{"each": {...}, "steps": [...]}`. The host writes the steps out once for each part, before anything else looks at the plan. From there it is an ordinary plan: same checks, limits, card, yes, undo.
- Over shares: `{"divide": "850.00", "currency": "CAD", "parts": [{"share": "60", "account": "6000"}, {"share": "40", "account": "6010"}]}`. A part says a share in percent or an `amount`; its other words are the company's own values.
- Over months: `{"divide": "18000", "currency": "CAD", "months": 12, "from": "2027-04", "day": 31}`. The 31st is the last day of a shorter month; without a day it is the last one, as 0294 books.
- In the steps stand `{"each": "amount"}`, `{"each": "day"}`, `{"each": "number"}`, `{"each": "account"}`; `{"inStep": 1}` is a step of the same part.
- **The cents:** the floor of the running total (`spreadEqualPeriods` for months, the same rule for shares). 1,000.00 over three: 333.33, 333.33, 333.34. The parts add up to the whole by construction.
- **Refused in words, nothing planned, all at once:** shares that are not 100 % ("60 % and 30 % are 90 %: 10 % is missing"); amounts that are not the whole (both sums and the difference); more decimals than the currency has; a part of 0.00; another currency on a record of the group; months 0 or above 120. A paper with sides whose sides differ is refused before it is written, with both sums (read from its posting binding, not from a name).
- The card shows the division as one table: part, day, amount, and the whole under it.

## 2. An act of the catalogue is done by the assistant (`{"act": "turnBack", "target": id, "answers": {...}}`)
- **General:** the engine's own `may`, `read` and `run`, the ones a button uses. The session knows no act by name. A plan holds the act, the record, the answers and the digest of what was read; the engine reads again at the yes, and another reading is refused.
- **Closed list:** an entry says `byAssistant` in the catalogue. This packet sets it on `turnBack` and `repeat` only. The other 46 acts stay closed until each has its own review; a test holds the list.
- It is there where the design offers the act, for who may do it, also where the company placed no button. The assistant says so when it is not there, and names the way in Customize.
- **The yes** is always a person's own. The card shows what the page shows: the lines with account number and name, the day, what follows.
- **Once:** the engine's own guard (0154, 0310) and the receipt under the plan's key. After a restart the engine is asked first whether it was done.

**Turning back.** Without a day the answer is the day of the journal itself, so that both are in one month. Is that month closed, the refusal says so and offers the first open day: "The books are closed through 30 November 2026. The first open day is 1 December 2026." Nothing is booked until the person says that day. The button says the same sentence.
**Which one.** "The one from Tuesday" is found by the ordinary list, by its day. Before the host takes a journal, it looks for others of the same day that can still be turned back. Is there one, and the person's words fit both, the plan is refused with number, words and amount of each: ask which. Words that tell them apart: the entry number, the amount or a word of the memo.
**Repeating.** New entry `repeat` on a journal ("Repeat this journal"): first month (the one after it), last month, day (its own), and whether the draft is prepared by itself (no, unless said). The last month has no default: it is the one question. The engine is `repeatingJournals.put`, unchanged; so is its refusal of a second set-up. It is offered only where the company added journals that repeat. Its page stays as it is.

## 3. One question
Everything that is missing in the whole plan is collected and named in one refusal, by the labels of the fields, each once however many lines lack it. The prompt says: ask it as one question.
An account that does not exist is refused at planning with those whose name or number is nearest, for who may read the books. Who may not is told by the ledger at the review, before the yes. **No new read is made for it.**

## 4. The yes
- Asked today, asked tomorrow: every place stays.
- **New, and stricter:** a chat that goes on by itself, or an AI employee whose owner lets it book, does not post a journal that rests on words alone. Two of the four points of exact proof (agreeing amount, agreeing name) need a second source, and words are only one. So the Post of a journal by hand, and every act above, waits for a yes there too. Drafts are still made without one.
- The card of a journal's Post names each account by number and name, also in a design without marks, where it named only the journal until now. Where the names may not be read, the numbers stand alone.

## Refusals, two people, undo, other companies
- Two at once: turning back posts once, the second is told by which entry. A draft changed between the card and the yes: refused, read again.
- Undo: a draft is archived; a journal is turned back; a journal turned back is written again; a repeat is stopped on its page.
- The design changed since the card: the plan is made again, as today. Another company's journal is not found.
- Cost: a plan is read in one pass. Same-day journals are looked for on one day only.

## Built red first; controls
`se1-cent-lost` (rounding each part by itself), `se1-share-not-whole`, `se1-two-on-a-day`, `se1-word-is-proof` (posts without a yes), `se1-act-not-listed`, `se1-other-reading` (the digest is not compared).

## Left out
A change or a stop of a repeat by the assistant; repeating by another rhythm than the month; the other acts of the catalogue; booking a prepared month by itself; accounts proposed from earlier choices (CHOICE-MEMORY-1, FIRST-GUESS-1).

## Grants
None.
