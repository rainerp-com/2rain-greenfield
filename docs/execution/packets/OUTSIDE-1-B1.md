# OUTSIDE-1-B1 — "Try it": one question of an engine, answered on a page of the company

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-B1` from main `f8fca1f721`. Design: `OUTSIDE-1-SITE.md`, sections 7 and 16 (row B1), `OUTSIDE-1-PRICE.md`, sections 4 and 5 (4b).
**RULE ZERO.** Which blocks make this, and can a company build the same without us? The company's own page (`declareFirstPage`) with one more kind of part. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## FOR THE OWNER, checked against the schema picture (`db/schema.snapshot.json`: two texts differ, nothing else)
- **No new function, table, login, role, right, grant or setting.**
- Two functions that exist are stated again with one line more (migration `0420`, number provisional): `staff_member_closed_part` and `staff_part_waits` now also keep a page that asks a question closed in the real sign-in.
- **What a person can do with it, once it is opened:** staff choose a thing, how many, from and until, on a page your company made, and read one of three sentences that your company wrote: yes, no, or "ask us". Nothing is saved, held or booked.
- **What stays closed:** all of it. The word is `asks` of "A page of your own"; no name opens it, and that kind of change waits for its own review anyway. Nothing opens for people outside: the block stands on no page for them, by the list of readers and by the schema.

## What carries it, and what is new
- **Used again:** the page, its form and its script; the count `booking.availability`, through the query gateway as the person who asks; its "first free" for things with working hours; `restsAsker` for rights; `recordChoices` and the reads behind names for what may be chosen; the boxes and the shape of a button's questions (`StepAsk`, moved to `asked-shape.ts`, which both read). Looked at and not enough: the sources of `engine-readers.ts` and the source conditions of 290 list what is saved; none can be given something.
- **The catalogue has a third kind of entry, the QUESTION** (`engine-sources.ts`): what it is given once and for each line, and one yes or no for each line. **One change to the design:** it is an entry of its own and not a source with `given`, so no list, report, file, workflow or record page can ever be offered one, and no reader has to leave it out. All there are stand in `engineQuestions`; a new one is one row. Our only row is "Is it free", for each type that can be booked and has no rule about who may have it.
- **One door for every answer** (`engine-questions.ts`). The page's part in the running release says what is asked, how many at most and in what words; the address says none of that. Each record that is named is read first as this person in this company; one they may not read never reaches the engine and is answered as one that is not there. Lines about one thing are counted together. An engine that gives a number, a name or a reason instead of yes or no is told as "ask us". B2 widens this door for amounts.
- **The part `try`** (staff pages, four on a page): question, heading, three sentences, highest number (1 unless the company says more). Reader rung 309, provisional.
- **"Pages open to people outside"**, an ordinary source over the function the preview reads: for whom, since when, by whom, why not, what is left out. It rests on no new right: whoever works in the company sees the same in the preview.
- **Customize** has one new control for forms, `groups`: the same few boxes several times. Any kind of change can use it.

## Decisions, one line each
- A thing with working hours is asked for one and for at most 31 days, because the read that knows the hours takes no more; else "ask us". A plain count would have said "free" at night.
- A kind or pool that nobody ever counted, and a count the engine gave up, read "ask us", not "no".
- The form is an address (GET): it works without a script, and a reload asks again. A question that asks for something private is refused by the catalogue.
- A time the clocks pass twice is the earlier one (ADR-0083).

## Controls (`test/evidence/OUTSIDE-1-B1.expected-red.json`, 8), each red for its own reason and back
`outside-b1-` `bare-number`, `highest-number`, `lines-of-one-thing`, `record-not-theirs`, `right-to-ask`, `closed-kind`, `closed-set`, `closed-worker`. 21 older evidence files quote the restated text of `0415` and point to `0420` now.

## Test it yourself (in the local demo; the real sign-in keeps it closed)
Customize, "A page of your own", New page: a name, who sees it, under "Question 1" choose "Is it free: …", write your three sentences, place "Question 1", save and activate. Open the page, choose a thing that is booked and one that is not, press "Ask".

