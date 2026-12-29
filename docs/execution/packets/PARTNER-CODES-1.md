# PARTNER-CODES-1 — a code or a name that belongs to one partner

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/PARTNER-CODES-1` from `packet/BATCH-286` 95b47e264; 59997560e is merged. Critical by content: rights, company separation, a rule held in the write's transaction. The orchestrator saw the design at 73a25296c and gave six rulings; all six are built.
Read at 7f03a09d45: REVISE, two musts (`claude/review-PARTNER-CODES-1-code`). Both are cured, see "After the read".

**Which blocks make this, and can a company build the same without us?** Yes. The codes are rows of a record type the company makes itself: two links it must have, a text it must have, and another text if it wants. One new block, "Codes of a partner" (`declarePartnerCodes`), says how those rows are read. Nothing names a trade, a type or a field.

**Grants: none. Migration: none. Package: none.** Codes are read by the lists people have, as the person who asks; a new code is saved by the type's own create. Closed for the staff sign-in until a review of its own (`staff-review-kinds.ts`).

## Look first
- There already: the type with two links and a text, with its list, import, papers, history and rights; in the shared list an exact search, one linked record as the scope, and a set of IDs.
- Missing: the partner as context where a thing is picked, searched, scanned, imported or printed; one code of one partner for one thing; learning a code.
- Why "Codes to scan" is not widened: there a code belongs to a thing and names it for everybody. Here it belongs to a pair, is a record with rights of its own, and may be the same at two partners.

## Claims
1. **The part of the design** (`partnerCodes`, reader 292). Without it a design compiles to the bytes it had. Turned on, changed and taken off in Customize, by hand and by the assistant's draft kind.
2. **One lookup** (`partnerCodesNamed`), asked by the boxes of a form with lines, the box beside a plain list to choose from, the questions of buttons, the search, a scan, an import and the assistant. The partner is whatever the line, else its record, names at any of its links; there is nothing to set up. Exactly the code first, marked "4711 at <partner>", then what begins with it. Without a partner every match is shown with whose it is.
3. **One code of one partner stands for one thing.** Asked after the row is written, in the same transaction, by every writer of a record (added, changed, moved, linked anew, brought back, from a file), under one lock for the type. Capitals, spaces and signs nobody sees make no difference; zeros and other signs do.
4. **The refusal** says that the code is in use at this partner, and for what only to who may open that record.
5. **An import** asks of a link column whose numbers it holds: theirs (the partner of the row, no names), or ours (names and own codes). Where nobody says it both are looked for, and a row with two answers is refused with both named.
6. **A paper** offers the partner's code and words among the fields of a line's or a record's link ("Bulb · Mark of Grower"). Of several codes the last one added. An issued bill, however often it is made, says the code that stood there at the Issue: archived, replaced, brought back or moved since, or the bill's own partner changed, it says the same. Nothing is printed where there is none; where nothing tells it any more, that is said before the paper is made. Who may not read codes is told what would stay empty before anything is made.
7. **Learning.** A text that found nothing, and then a thing that was chosen, offers "Remember 4711 as Hinge", only to who may add such a row and only where the record names one partner. One press; pressed again it adds nothing.
8. **Rights and companies.** Who may not open the partner, the thing or the codes learns of none by a code. A company has its own codes, also for a partner all companies share.

## After the read
- **Must 1.** A scan goes by the partner the page's saved record names, on its page, on its form and in a pop-up over it; a partner chosen in the form or pop-up comes first. The note of a scan ends "Found as 4712 at Ada."
- **Must 2.** Claim 6. Found on the way: a thing that more than 100 codes name is now read whole; before, its paper could say an older code or was refused.
- **An older fault, cured by one line** (`surface-client.ts`): a saved record that opened without a link box took no scan, and none after it, in a box of a line which a scan had added. Nothing was said.
- **Speed.** What a code names is opened in one read, a text is looked for in the rows alone, and names are looked for meanwhile. **Full-width letters** are the same letters, for the rule and when typed; a code stored in them is found only when typed so.

## Limits
- A pack of a partner ("their 4711 is a box of 12") is not known. Today a company puts a number field on its type of codes and prints or reads it there; no quantity is changed by it.
- Boxes of built-in documents find by codes; their papers do not print them, because those documents hold the partner and the item as a stored ID and not as a link (PAPER-NAMES-1).
- A plain list to choose from still shows 100 records at most; the box beside it finds only among those.
- A scan of an unknown code offers no learning; typing it does. A code of a batch or unit, and guessing by likeness, are left out.
- Codes that stood twice before the block was turned on are kept and asked about. While a type has codes of a partner, writes of that type wait for one another; a file holds them for its seconds.
- A paper asks for the codes of each printed thing by itself: 300 different ones are 300 small reads, four at a time.
- A row of codes that came without its history (copied into the database) prints nothing on an issued bill, and that is said first.
- Merging two partners or two things is refused while live codes name the one that goes, as for any link: change the codes first.

## Cost, on 100,000 codes of one partner
In the browser, from the last key to the answer, the box's own wait of 150 ms with it; the middle of five, this file alone on the machine: by name 235 to 252 ms, by code 272 to 288 ms, with a partner named 264 to 308 ms. The heaviest box (a partner named, two letters, fifty different things) 301 to 325 ms; it was 1,245 ms. That is at or a little over 300 ms with the wait, about 150 to 175 ms without it. Adding a code 46 ms, a plain record 23 ms. With two other test files beside it the heaviest was 432 ms.

## Controls (`test/evidence/PARTNER-CODES-1.expected-red.json`, 5)
`partner-code-two-things`, `partner-code-at-once`, `partner-code-company`: each run red and restored at dabe6ad7b. `partner-code-saved-record` at 9b9e99f54, `partner-code-issued-day` at 6da9e323f: red and restored. `apa-written-value` of APPROVED-AMOUNT-1 follows its text, which has one more line; its claim is unchanged.

## Decisions
- The box beside a plain list to choose from is an addition of ours: such a list cannot be searched, so a code had no way in.
- Two rows that give the same code to the same thing are allowed: they say nothing else, and a merge can lead to them.

## Gates (Node 22.22.2, PostgreSQL 16; the first round, at dabe6ad7b)
- Done when: `partner-codes` (rule, two at once, rights, companies, files, taken off), `partner-codes-clicks` (boxes, learning, scan, paper, search, assistant, 100,000 codes), `partner-codes-issued` (an issued bill made again), `partner-codes-customize-clicks` (on and off by clicking). All on made-up types.
- PostgreSQL neighbours, 18 files, 0 failed: `record-codes`, `-import`, `-merged`; `file-import`, `-rights`, `-clicks`; `paper-names`, `-issued`, `-clicks`; `linked-paper`; `scan-forms-clicks`, `scan-starts-clicks`, `scan-lines-kept-clicks`; `find-anything`, `unique-scope`, `staff-open-kinds`, `link-later`, `approved-amount`.
- All unit and integration files, in two parts because the first run reached its time limit. Seven reds, each green again alone: five closed lists and fingerprints that lacked the new part, one older commit missing in this shallow copy, one that wants a committed tree. The recorded pages moved in their script only; the assistant's words grew by this one kind only. The new part goes with every other part of Customize (`part-pairs`), none refused.
- After the read, only what the cures touch: `partner-codes` 12, `-clicks` 8, `-issued` 5 (new), `-customize-clicks` 3; `paper-names` 18, `-issued` 3, `-clicks` 1; `linked-paper` 12; `scan-forms-clicks` 11, `scan-lines-kept-clicks` 9, `scan-starts-clicks` 7; `record-codes` 14; `find-anything` 24; `file-import` 10: 0 failed. The recorded pages (`surface-data-binding`) differ in their script only. The unit and page tests that name the changed files, types, eslint, prettier, `regen-shared --check` and `check-expected-red.sh`: green. Architecture: the same reds as below and no other (seven of the eight seen; the file of the lease was cut by its time limit). This round ran on Node 22.24.0, not the pinned 22.22.2.
- Before it: compiler and assistant 355 passed; two timed ones and one that reads an older commit are green alone. Types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: green.
- Architecture 509 passed. Eight red that this machine cannot do, for the orchestrator to run: three "matrix pre-lock guard" and "refuses to start", "matrix lock and legacy-process waits", two on recording a lease (no Docker, user root), and two of `ci-checkout` (shallow history).
- NOT VERIFIED: the full CI; `check-records.sh`, which stops here on a commit the shallow copy lacks; a real scanner; a live model.

## Test it yourself
1. Customize: add the types Partner, Thing and Code (a text "Number"), with two required links from Code to the others. "Codes of a partner", Code: choose the two links and the text, publish.
2. Add "4711" for a first partner and one thing, and "4711" for a second partner and another. Try a second thing for the first partner's 4711: it is refused and says for what it stands.
3. Open a form that links to a partner and has lines with a thing. Choose the first partner, type 4711 in a line. Choose the second and type it again. Leave the partner empty: both are shown.
4. Type a number nobody has, then choose a thing by its name: press "Remember ...".
5. "Document templates", the type with the lines: among the columns is "Thing · Number of Partner". Print it for each partner.
6. "Records from a file" on a type with both links: match the column with their numbers to the thing, and choose "Their numbers".
