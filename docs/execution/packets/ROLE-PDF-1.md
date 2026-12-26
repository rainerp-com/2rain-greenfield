# ROLE-PDF-1 — A company ticks that a role may make and open papers of records it reads whole

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/ROLE-PDF-1` from `packet/BATCH-277` 074177a8d. Critical: migration `0353_role_papers` (rights). Operation reader 261. The owner's yes of 26 December: "a role may make PDFs of records it can already see", off until the company ticks it. Trades: a hire clerk's quote, a repair technician's work order. No question is open.

## What exists and is reused
- The ticks of ROLE-CHOICES-1: form, reviewed change, approver's text, version of the role, who may write one, the losses at a go-live.
- Making, screening and storing a paper; the design each paper was made with; the check of what a kept paper shows (PAPERS-LINKED-1, PAPER-NAMES-1).

## What is new
1. **One more tick, `makePapers`:** "May make and open papers of records it reads whole". It becomes one right for each record type the SAME role reads (`permission.document_paper_<type>`), as "Adds files" does. No tick of today brings it, and "all rights" cannot carry it.
2. **The company on the paper.** A new database function gives the printed name of the company, and nothing else of that record, to who holds this right in that company. A paper prints no address and no logo of the company today, so none is given; tax numbers stay what the bill itself prints.
3. **Making.** Every printed field, line, linked name and figure is asked of the person's own reads. If one is closed, nothing is made, and the refusal names no value. "Press again to leave it out" stays with who has it today: with the tick a paper is whole or not made.
4. **Opening and the list of files.** A paper that opens only through the tick is asked the same by the design it was made with, whoever made it, and by what the role may see today. One that fails is not listed and not opened. A person who may open it today is asked nothing new.
5. **Stays closed with the tick alone:** a paper that was signed, its bundle and its signature lines; the preview; the email of a paper; a customer's statement; files people added; papers of records all companies share.
6. **Closed in the real sign-in** under a part name of its own, `rolePapers`, also where `roleChoices` is open.

## Doors and functions that change
- **SQL, stated again from their last text:** `staff_choice_grants` (0301), `staff_part_waits` (0352), `document_module_fields_declared` (0060, named so in 0130), `document_module_generated_allowed` (0349), `stage_document_upload` and `document_publish_stage` (0136), `read_generated_document_receipt` (0060).
- **SQL, new:** `document_paper_company`, `list_document_papers`, `read_document_paper`, `document_paper_shown` and their helpers. `document_sources_held`, `list_document_versions`, `read_document_version` and everything about signatures, links and emails keep their text.
- **Code:** `role-choices.ts`, `role-choice-words.ts`, the role form, `document-attachments.ts`, `document-company-brand.ts`, `document-publication.ts`, `staff-review-kinds.ts`.

## Where the neighbours meet this
- ONE-SHOP-ROLE-1 and SOLE-GIVER-1 may state `staff_part_waits` or the role functions again: one last text with all rows, `rolePapers` among them. LINK-SET-LATER-S3 shares no function.

## Decisions
- `staff_member_closed_part` is asked of members of a set and never of a role, which is reviewed alone; so the row stands in `staff_part_waits`, as `roleChoices` does.
- The right is per type and per role: a person with the tick in one role and another type in a second role makes no paper of that other type.
