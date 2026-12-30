# OUTSIDE-1-B1 — "Try it": one question of an engine, answered on a page of the company

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-B1` from main `f8fca1f721`. Design: `OUTSIDE-1-SITE.md`, sections 7 and 16 (row B1), `OUTSIDE-1-PRICE.md`, sections 4 and 5 (4b).
**RULE ZERO.** Which blocks make this, and can a company build the same without us? The company's own page (`declareFirstPage`) with one more kind of part. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## Before the first line of code
- **What carries it.** The page and its form (`page-parts.ts`, `page-form.ts`, `own-page.ts`); the catalogue `engine-sources.ts` with its two registries; the count that exists, `booking.availability`, asked through the query gateway as the person; `restsAsker` for rights; `recordChoices` for what may be chosen; `ask-fields.ts` and the shape of a button's questions (`StepAsk`).
- **New.** (1) In the catalogue, beside figures and sources, a QUESTION: `given` once and for each line, one yes or no for each line. It is an entry of its own and not a source, so no list, report, file, workflow or record page is ever offered one. (2) One gateway, `engine-questions.ts`, through which every answer leaves: it hands out one of three sentences of the company and nothing else. (3) The part `try` with the question, the three sentences and the highest number that may be asked. (4) First question: "Is it free", one for each type that can be booked. (5) "Pages open outside" as an ordinary source, over the function that exists.
- **Files.** `cm/asked-shape.ts` (the shape moves out of `step-catalog.ts`), `cm/booking-free-question.ts`, `cm/outside-doors-source.ts`, `pp/engine-questions.ts`, `pp/booking-free-read.ts`, `pp/outside-doors-read.ts`, `web/try-it.ts`; small edits in the page block, one migration for the closed part.
- **Not built.** No price (B2), no visitor, guest, login or desk (C7), no telling when a door closes (`engine-facts`), nothing saved or held.
- **Closed** by the word `asks` of `declareFirstPage`, in `staff_part_waits`, `staff_member_closed_part` and `onNoForm`. No name opens it.
