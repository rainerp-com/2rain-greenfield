# OUTSIDE-1-SITE — design of the public site (slice 6)

Status: DESIGN
CI tier: docs
Branch `packet/OUTSIDE-1-SITE` from `packet/BATCH-289` 0966c3a1b7. Documents only: no program, no migration, no test. Tier of what it describes: Critical (strangers, money, company separation). The design is `docs/design-notes/OUTSIDE-1-SITE.md`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Section 15 of the design answers it part by part. Two new blocks, "Ask outside" and "Try it", each with the reason why no existing one could be widened; all else is widened. No fifth catalogue, no engine that knows a page or a type.

## What it decides
1. The site is a process of its own, on a domain apart from both passkey domains, one host for each company, with the visitor's login and one for guests. No function gives a visitor the pages themselves today; that is its first piece (C1).
2. Addresses hold the record enciphered, with a key on the server alone; a restored backup ends guests, codes, sign-ins and the door by the restore number, and a sender is told a random word, never a number.
3. Pictures: five minutes in the browser for everyone's, `no-store` for customers'.
4. A question is a source of `engine-sources` that is given something, in the shape a button's questions have. Not a query of the release.
5. The site asks and saves as a program of the company, never as the person who opened it. This changes one sentence of `OUTSIDE-1-PRICE.md`, section 6; that note was not in this lane's scope, so it is said in the design alone.
6. The basket is the lines of a form that was not sent yet. A request is made and sent in one transaction through the ordinary gateway, once.
7. One reader says what a step needs; the step judges alone. One new fact (`linkedHas`), one widened (`billsPaid`) and one new kind (`wordsAgreed`) answer the six missing facts, and every requirement gets a "when".
8. "Make the order" stays `documentGenerations`: several lists of lines, choices, addresses, dates, files, and the difference shown first.

## Questions for the owner (at the top of the design, each with advice)
Three closed logins · two emails with fixed words without a press · sending without a passkey until email works · erasing after a time (needs a decision document, ADR-0010).

## The pieces
A1 to A8 and B1 to B5 serve staff and need no yes; first A1, A5, A8. C1 to C13 are the site: C7 and C8 wait for DOOR-1, C12 for MAIL-1 and its slice 3. G1 and G2 come before any page for customers. E waits for question 4.

## Changed beside it
`OUTSIDE-1.md`: the catalogue question is decided, the missing facts are fewer than thought, sections 8.6 and 9 point here. `OUTSIDE-1-WINDOW.md`, section 9: no browser cache for customers' pictures.

## Read
Binding: RULE-ZERO, OWNER-RULES-1225, AGENTS.md, OUTSIDE-1, -WINDOW, -PRICE, BATCH-289, the reviews of OUTSIDE-1-WHOLE and of the list of BATCH-289. By git: the records of MAIL-1, MAIL-2, DOOR-1 with DOOR-1A, 1C, 2 and its slices, partly; of their code the front of the door, its call and its logins. The code the design names was read at the lines it names, not run.

## Not checked
Section 18 of the design. No test and no database was run here.

## Gates
`regen-shared --check`: every derived shared value is current. New document names: none (no source file changed). `prettier --check` on the four documents passes, but the repository leaves `docs/` out of prettier, so it says little. The records checks warn without failing (build mode): of this record they say only that they do not know the line `CI tier: docs`, as of the other design records that carry it.
