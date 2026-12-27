# ROLE-PDF-1 — A company ticks that a role may make and open papers of records it reads whole

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-26, `packet/ROLE-PDF-1` from `packet/BATCH-277` 074177a8d. Critical: migration `0353_role_papers` (rights). Operation reader 261. The owner's yes of 26 December: "a role may make PDFs of records it can already see", off until the company ticks it. Trades: a hire clerk's quote, a repair technician's job sheet. No question for the owner is open. Full review by `claude/review-ROLE-PDF-1`: **ACCEPT at 4305736a3**, no blocking point. Product code final at 05ab22513; every later commit is tests, controls and this record.

## Claims
1. **One more tick, `makePapers`:** "May make and open papers of records it reads whole". It becomes one right for each record type the SAME role reads (`permission.document_paper_<type>`). No other tick brings it, "all rights" cannot carry it, and only the owner, or who holds what it brings, may set it.
2. **Of the company its printed name, nothing else.** `document_paper_company` gives it to who holds that right in that company; the company's own record stays closed. A paper prints no address and no logo of the company today, so none is given. Tax numbers stay what the bill itself prints.
3. **A paper is whole or not made.** Every printed field, line, linked name and figure is asked of the person's own reads. If one is closed, nothing is made, and the refusal names no value. "Press again to leave it out" stays with who has it today.
4. **Opened under the same check, whoever made it**, by the design it was made with and by what the role may see today. A paper that fails is not listed either. Another's job is refused as one that does not exist.
5. **The tick alone does not bring:** a signed paper, its bundle or signer; the preview; the email of a paper; a customer's statement; added files; papers of records all companies share.
6. **A paper may now stand beside a restricted role.** READ-SCOPE-1 refused every paper beside a role that sees only its own records, and every field that was ever printed could not be hidden: then no technician has a job sheet, and no price is ever hidden. Allowed now: a paper of the record's OWN fields and lines. In return each door to a paper (open, download, signature section, signed bundle) asks what the person's roles keep from them, with or without the tick. Refused as before: a paper that reads the field or the records through a link, a linked table or a figure, and hiding the number a paper is filed under. The approver reads that the role neither makes nor opens such papers.
7. **Closed in the real sign-in** under a name of its own, `rolePapers`, also where `roleChoices` is open.
8. Taken off, the next press is refused, also on an open page.

## Doors and functions that change
- **SQL, stated again from their last text:** `staff_choice_grants` (0301), `staff_part_waits` (0352), `document_module_fields_declared` (0060, named so in 0130), `document_module_generated_allowed` (0349; its text is now `document_module_paper_allowed`), `stage_document_upload`, `document_publish_stage` (0136), `read_generated_document_receipt` (0060).
- **SQL, new:** `document_paper_company`, `list_document_papers`, `read_document_paper`, `document_paper_shown` and six helpers. Untouched: `document_sources_held`, `list_document_versions`, `read_document_version`, and all about signatures, links and emails.
- **Code:** `role-choices.ts`, `role-reads.ts` (claim 6), `document-attachments.ts`, `document-company-brand.ts`, `document-publication.ts`, the words, the role form, `staff-review-kinds.ts`, the assistant's sentence on roles.

## Decisions
- `staff_member_closed_part` is asked of members of a set and never of a role, which is reviewed alone; so the row stands in `staff_part_waits`, as `roleChoices` does.
- `document_sources_held` is not called for the tick: `document_module_paper_allowed` asks the same lists and rights by the design the paper was made with, and today's as well. Calling both doubled the time of a list.
- Tick in one role, the type in another: no paper of that type.
- Preview is not in the owner's sentence, so it is refused in words; Generate PDF is offered beside it.
- Customer B's pins: `schema` and `words` of the assistant moved. Compared text by text with the base: one more choice and its explanation, nothing else.
- Two sentences on the form changed: "Opens files" no longer says that no role can open a PDF.

## Where the neighbours meet this
- **`staff_choice_grants`** is stated here and in ONE-SHOP-ROLE-1, **`staff_part_waits`** here and in several pieces of 278 to 280: one last text with every tick and every row (`document_paper_` and `rolePapers` are this packet's). The later text alone drops a tick without a conflict.
- Migration 0353 and reader 261 are claimed by others too; both are to be numbered at the join (`ROLE_PAPERS_OPERATION_READER`, and its place in `line-host.test.ts`). LINK-SET-LATER-S3 shares no function; `contact_version_allowed` (278, READ-LINK-90-1) is not touched here.

## The review's owed tests
1. A role with a hidden field and the right to send the document's email: **built after the ACCEPT**, `role-papers-email` with its control. It sends neither its own paper nor the manager's file to an address it types; a role that sees the field reaches the page for the yes. `document_email_apply` (0284) does not ask about hidden fields itself: ROLE-SEND-1 must ask in the send as well.
2. `makePapers` and `ownResult` on one role, on one role each, and each with only its own name open: owed on the joined tree. The review's ten join notes count, first of all that FILE-OFF-1 also states `document_publish_stage`, and that a change of `document_module_generated_allowed` now belongs in `document_module_paper_allowed`.

## Filed
- The day of a lot beside its number is printed only to who may read it; the paper does not say that it was left out (LOT-EXPIRY-1).
- The assistant's sentence on hidden fields still advises to take a field off a paper first; harmless, no longer needed.
- `Preview template` stands on the page of a person who may only make papers and answers with the refusal.

## Controls (`test/evidence/ROLE-PDF-1.expected-red.json`, 15)
All 15 red and restored here with the repository's runner, each name after `role-papers-`: `type-by-type`, `database-asks-the-tick`, `company-name-asks-the-tick`, `whole-in-the-database`, `name-and-nothing-else`, `own-company`, `never-in-part`, `never-by-email`, `hidden-price`, `hidden-price-without-tick`, `hidden-not-emailed`, `signed-stays`, `wait-in-sql`, `wait-in-the-worker`, `linked-still-refused`. `hidden-price-without-tick` first survived: the quote prints a linked name, so an older check refused it; the test now has a paper that only the new check can refuse.
**Older controls that follow restated text to 0353, 32:** APPROVE-BY-AMOUNT-1, BATCH-268, BATCH-272, CLOCK-FIX-1, DOCS-1 (10), FILES-STAGING-1 (10), KIND-COUNT-1, LINK-DAYS-1, PREPAID-SPREAD-1, RHYTHM-CUSTOMER-1, ROLE-CHOICES-1 (2), SEVERAL-UNITS-1, SMALL-GAPS-275. Two follow changed code: `papers-linked-bundle-unasked`, `role-choices-attach-only-what-is-read`. New words, same claim: `generated-pdf-staging-stored-source`, `files-staging-c7-attach-authority`. Run here, red and restored: `role-choices-attach-only-what-is-read`, `files-staging-c7-attach-authority`, `papers-linked-bundle-unasked`, `generated-pdf-staging-stored-source`, `generated-pdf-company-brand-source-revocation` (the last two with a production build). The others: `validate` only (clean).

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- **Clean on the last tree:** typecheck, eslint and prettier on every touched file, `regen-shared --check`, `expected-red validate`; the schema snapshot written again from 353 migrations is the same byte for byte.
- **PostgreSQL, green, the packet's own:** `role-papers` 8 (one of them clicked in a browser), `role-papers-later`, `role-papers-email`, `contract-signatures` 28 (one longer), `role-choices-role`. **Neighbours:** `role-choices` 12, `-files` 9, `role-reads` 12, `paper-names` 18, `linked-paper` 12, `-signed` 6, `document-templates`, `document-attachments` 24, `document-form-staging` 28, `customer-link-days` 10, `customer-link-uploads`, `invoice-words` 19, `lot-expiry-paper` 3, `batch-277-paper-link`, `proof2-make-paper` 3, `owner-clicks-approve-by-amount`, `staff-finished-goods-closed`, `migrations` 10.
- **Unit:** the 105 files that name roles, papers, readers, drafters or closed parts, green (not the whole suite of 533); the pair lists: every refusal says what it said, and the 26 designs with the role ticks work. **Compiler and integration:** 51 files; five tests failed on time or processor limits while everything ran at once, and pass alone (`performance-budget`, `document-pdf`, `workflow-host`); so does `logistics-discovery`.
- **Architecture:** all 47 files. Red as in earlier records, because they need Docker or a user who is not root: three of the matrix guard, one deadline (`matrix lock and legacy-process waits`), two leases.
- **List of 32 papers of one record:** 2.3 s by the tick, 2.2 s for the manager, on a busy machine.

## Not verified
- The whole matrix, the other shares of `part-pairs`, the full-replay snapshot (it holds the module schema only, which this packet does not touch).

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" roleChoices rolePapers`. As the owner: Customize, "Staff role", type the role's name, tick its permissions and "May make and open papers of records it reads whole"; read the preview, send, approve and give the role on Decisions.
2. As that person: open a record with a paper, Files, Generate PDF. The paper stands in the list, those of others too. Take away the right to a type that the paper names: the next press says that it prints something you may not see.
3. Or run (2 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/role-papers.test.ts`.
