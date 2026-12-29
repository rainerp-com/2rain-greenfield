# PARTNER-CODES-1 — a code or a name that belongs to one partner

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/PARTNER-CODES-1` from `packet/BATCH-286` 95b47e264; 59997560e is merged. Critical by content: rights, company separation, a rule held in the write's transaction. The orchestrator saw the design at 73a25296c and gave six rulings; all six are built.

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
6. **A paper** offers the partner's code and words among the fields of a line's or a record's link ("Bulb · Mark of Grower"). Of several codes the last one added; on an issued bill the last one before it was issued. Nothing is printed where there is none. Who may not read codes is told what would stay empty before anything is made.
7. **Learning.** A text that found nothing, and then a thing that was chosen, offers "Remember 4711 as Hinge", only to who may add such a row and only where the record names one partner. One press; pressed again it adds nothing.
8. **Rights and companies.** Who may not open the partner, the thing or the codes learns of none by a code. A company has its own codes, also for a partner all companies share.

## Limits
- A pack of a partner ("their 4711 is a box of 12") is not known. Today a company puts a number field on its type of codes and prints or reads it there; no quantity is changed by it.
- Boxes of built-in documents find by codes; their papers do not print them, because those documents hold the partner and the item as a stored ID and not as a link (PAPER-NAMES-1).
- A plain list to choose from still shows 100 records at most; the box beside it finds only among those.
- A scan of an unknown code offers no learning; typing it does. A code of a batch or unit, and guessing by likeness, are left out.
- Codes that stood twice before the block was turned on are kept and asked about. While a type has codes of a partner, writes of that type wait for one another; a file holds them for its seconds.
- A paper asks for the codes of each printed thing by itself: 300 different ones are 300 small reads, four at a time.
- Merging two partners or two things is refused while live codes name the one that goes, as for any link: change the codes first.

## Cost, on 20,000 codes of one partner
In the browser, from the last key to the answer: by code 241 to 269 ms, by name 242 to 263 ms, in five runs. The lookup alone 39 to 75 ms. Adding a code 33 ms, a plain record 19 ms.

## Controls (`test/evidence/PARTNER-CODES-1.expected-red.json`, 3)
`partner-code-two-things`, `partner-code-at-once`, `partner-code-company`: each run red and restored at dabe6ad7b. `apa-written-value` of APPROVED-AMOUNT-1 follows its text, which has one more line; its claim is unchanged.

## Decisions
- The box beside a plain list to choose from is an addition of ours: such a list cannot be searched, so a code had no way in.
- Two rows that give the same code to the same thing are allowed: they say nothing else, and a merge can lead to them.

## Gates (Node 22.22.2, PostgreSQL 16; the program's files are those of dabe6ad7b)
- Done when: `partner-codes` (rule, two at once, rights, companies, files, taken off), `partner-codes-clicks` (boxes, learning, scan, paper, search, assistant, 20,000 codes), `partner-codes-customize-clicks` (on and off by clicking). All on made-up types.
- PostgreSQL neighbours, 18 files, 0 failed: `record-codes`, `-import`, `-merged`; `file-import`, `-rights`, `-clicks`; `paper-names`, `-issued`, `-clicks`; `linked-paper`; `scan-forms-clicks`, `scan-starts-clicks`, `scan-lines-kept-clicks`; `find-anything`, `unique-scope`, `staff-open-kinds`, `link-later`, `approved-amount`.
- All unit and integration files, in two parts because the first run reached its time limit. Seven reds, each green again alone: five closed lists and fingerprints that lacked the new part, one older commit missing in this shallow copy, one that wants a committed tree. The recorded pages moved in their script only; the assistant's words grew by this one kind only. The new part goes with every other part of Customize (`part-pairs`), none refused.
- Compiler and assistant 355 passed; two timed ones and one that reads an older commit are green alone. Types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: green.
- Architecture 509 passed. Eight red that this machine cannot do, for the orchestrator to run: three "matrix pre-lock guard" and "refuses to start", "matrix lock and legacy-process waits", two on recording a lease (no Docker, user root), and two of `ci-checkout` (shallow history).
- NOT VERIFIED: the full CI; `check-records.sh`, which stops here on a commit the shallow copy lacks; a real scanner; a live model.

## Test it yourself
1. Customize: add the types Partner, Thing and Code (a text "Number"), with two required links from Code to the others. "Codes of a partner", Code: choose the two links and the text, publish.
2. Add "4711" for a first partner and one thing, and "4711" for a second partner and another. Try a second thing for the first partner's 4711: it is refused and says for what it stands.
3. Open a form that links to a partner and has lines with a thing. Choose the first partner, type 4711 in a line. Choose the second and type it again. Leave the partner empty: both are shown.
4. Type a number nobody has, then choose a thing by its name: press "Remember ...".
5. "Document templates", the type with the lines: among the columns is "Thing · Number of Partner". Print it for each partner.
6. "Records from a file" on a type with both links: match the column with their numbers to the thing, and choose "Their numbers".
