# PAPERS-LINKED-1 — a paper shows what stands on linked records

Status: BUILT (finished by the joining lane of BATCH-273; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51888075373
Lane 2026-12-24, `packet/PAPERS-LINKED-1` from `packet/BATCH-270` b07ff7aaa. Critical: migration `0324_papers_linked` (rights and freshness of a printed file). Reader rung `LINKED_PAPER_SURFACE_READER` 235. Review: ACCEPT, round 3, at `4b9bcf4d1`. PROOF-2 list, MAKE 10 and 17.

## Start
- **Existed:** a paper printed the record's own fields and its own lines (`document-templates.ts`), kept the rows and revisions it was made from (0060), and every door asked one SQL check. The record's read already worked out its totals and named those it withheld.
- **Missing:** records that link to the record, what stands under them, and those totals; people typed them again. OWNER-PRINT-1 (stopped, unmerged) has own-line sums and a staff page; neither is taken.
- **Slice:** two layout blocks in the same template, change kind, form, drafter and approval: `linkedTable` (columns, order, sum, one table under each record; two levels) and `worked` (a total or worked-out field the record's read already gives).

## Claims
1. Sections 2,400.00, 1,500.00, 700.00 print with their lines and a sum of 4,600.00; with a discount of -30.00 the total on the paper is 4,570.00, the figure of the page. Nobody types it. A hire with its deliveries prints by the same code.
2. The paper is read with the maker's rights. A table, a column, the lines or a figure they may not see is named, nothing is made, and only a second press for exactly that list makes the paper without them. It is never printed as 0, and a part of a sum is never printed as the whole.
3. **(B1)** A made paper keeps its bytes whatever happens to the linked records later. Who opens it, or its signature bundle, is asked what its maker was asked: every list, field and figure, own records only and hidden cost included. One thing missing: 404 "This paper shows something you may not see, so it does not open for you." The approver reads which role a printed figure keeps out, whether the paper or the restriction came first.
4. **(B2)** A paper with parts left out is for use inside: no link, e-mail, signature or waiting move takes it, its file name ends "(parts left out)", and the sender reads why.
5. **(B3)** Every printed or added amount is in the paper's currency: a fixed one is refused in words at the draft, a stored one when the paper is made (columns, sums, lines, totals, the record's own money). Amounts in the new blocks print with their currency.
6. **(B4, rule J)** The company names the stages of the linked record that are left out, and the approver reads them. None named: all are printed, each with its stage beside it. No stage is guessed from its shape or its mark. **(B5)** A printed stage is a printed field: a customer link must name it ("Stage of Delivery"), and it needs its own disclosure right. Without a name of its own that right was the field's ID, already the right to report on it, and a release with such a link could not be served: `customer_disclose_permission` names it, for the owner's seat (0233) too.
7. A customer signs or answers only while what is printed or counted of the linked records is as it was: stored values are compared, not revisions. A remark, a stage that counts the same, or a new record in a stage the total never counts stops nothing; a price put back signs again with the same invitation.
8. A customer link names every printed column and figure to the approver; a figure has its own disclosure right, as a field has.
9. A paper without the new blocks has the same bytes (digest taken from the base), sources and reader floor as before. Both blocks stay closed in the real sign-in, in the worker and in the database. No role, change kind or account is new. One right has a name of its own: to show a stage to a customer. Only the owner's seat gets it, and only through a live link the owner approved that names that stage.

## Decisions
- **After the signature:** the record's own lines cannot change under a signed paper today; linked records can, unless the company sets "What was agreed stays" for them. A move that waits for the signature then refuses while a printed or counted value differs. The approver reads this.
- Limits: 100 linked records, 300 rows under them or behind a figure, 25 lists a paper; more is refused in words with the count. **100 records with 300 rows: 3.2 to 3.4 s** here for press, making and storing (the limit is 20 s).
- Rows always have an order; when none is chosen it is the line number, else the first column. The approver reads it.
- A total whose rule reads more than the stage (another field, a date window) cannot tell beforehand which new record counts, so there any new record stops the signature, to the safe side; under a total of totals the same holds for a new uncounted record with lines of its own.
- A link that already prints the record's OWN stage asks for the new name after 0304 and shows the customer nothing until the next go-live gives it. The shipped application has no such link.
- At most 50 stored values of each record are compared (an address holds 16, a date with a time 9); more is refused in words at the draft. The headings of the lines go to a new page with their first line.
- An empty value prints as "-" and a choice as its name in the new blocks only. A number whose type names no currency (an item's standard cost) prints without one.
- The form holds one linked table; the language allows more. The page writes the total as it always did (4570); the amount is the same.
- **For the join:** the assistant's prompt grows by about 4,500 characters for the shipped application, for every company. It names links only, not their columns again.
- `db/schema.snapshot.json` on the base lacked 0299 to 0303; it is regenerated here, so its diff is larger than this packet.

## Not built (listed)
- Clocked hours on a paper: refused at the draft, because a paper could not tell later whether they changed.
- Names of linked records (a section's supplier) as columns; a link through a third record.
- The staff page of OWNER-PRINT-1; opening the blocks in the real sign-in.
- A maker who sees a shared list only by a tick of the role gets "unavailable", not the question.

- Under a total of totals, a new record that is not counted but has lines of its own still stops the signature: the safe side.
- A link that already prints the record's OWN stage as an ordinary field shows the customer nothing until the owner next makes a design live, which gives the right. The shipped application has no such link.
- What a button made or billed (MADE-PLAN-1) cannot be printed yet; refused in words at the draft (BATCH-273).

## Controls
19, all prefixed `papers-linked-`, each red for its declared words and restored, one by one with the repository's runner, on 4b9bcf4d1 with the test corrections below: `left-out-unasked`, `currencies-added`, `draft-currency`, `figure-without-sources`, `old-paper-closed`, `stale-signed`, `move-on-old-paper`, `figure-undisclosed`, `closed-for-staff`, `opened-unasked`, `hidden-cost-opened`, `bundle-unasked`, `part-offered`, `cancelled-printed`, `stage-unsaid`, `stage-undisclosed`, `link-hides-stage`, `remark-stops-signing`, `uncounted-stops-signing`.
Older ones that follow restated text to its migration, 0324 since the join (only `validate` was run on the present text): DOCS-1 (3), SIGNED-MOVE-1 (5), X14-CUSTOMER-LINKS-S1 (1), BATCH-266 (1), BATCH-268 (2), DOC-GRANTS-1 (2).

## Gates
PostgreSQL 16, Node 22.22.2; passed/failed, on the code of 4b9bcf4d1.
- **Red at 4b9bcf4d1, cured by test corrections, all four made at the join of BATCH-273**:
  1. `linked-paper-signed`, first case: without the read of the sections the signed copy is closed earlier, by the database, with other words. The case holds both now, that one and a withheld figure.
  2. `line-host`, the list of reader numbers: add `LINKED_PAPER_SURFACE_READER`.
  3. `company-rule-pins.json`, `customerBWords`: targets, prompt, schema and words move; `diff`, `customerB` and `customerABefore` do not. New for company B, compared text by text: the offers `linked`, `worked` and `stages`, "Linked records" lines in the prompt, the drafter's keys `linked`, `under` and `leaveOutStages` with their sentence. Nothing is taken away. 2 and 3 corrected: 35/0 with `compile-perf-combined`.
  4. `regen-shared --check`: `CLASSIFIED` 2122 becomes 2128 (`node scripts/regen-shared.mjs`).
- **PostgreSQL**, the other files: `linked-paper` 12/0, `linked-paper-clicks` 1/0, `contract-draft` 4/0, `contract-signatures` 28/0, `customer-link-decisions` 30/0, `-uploads` 1/0, `-views` 1/0, `customer-statements` 11/0, `document-attachments` 24/0, `document-email-kinds` 8/0, `-reminders` 9/0, `document-emails` 13/0, `document-templates` 9/0 (1 skipped), `migrations` 10/0, `signature-slot-consent-floor` 12/0, `-rollback` 1/0, `signed-move` 10/0, `-approval` 4/0, `staff-closed-go-live-notice` 1/0, `staff-finished-goods-closed` 1/0, `staff-open-kinds` 1/0, `staff-owner-document-grants` 1/0; `role-choices-files` 7/2: one case and its parent, the test itself sends unsorted ticks, which the base refuses in the same words.
- **Unit and integration** 4013/14 (2 skipped): three are 2, 3 and 4 above; `compile-perf-combined` ran out of time beside the other runs and passes alone; the rest fail on the base as well: `learn-tour`, `customization-ai-draft-slice2`, `fixed-asset-depreciation`, `merge-points-at`, `part-pairs`.
- Typecheck, eslint, prettier, `check:app-release`, expected-red `validate`, language coverage, tenant inventory, repository hygiene, reachability: green (one lock test that preflight skips fails here). CI workflow tests 37/0 before round 3.

## Not verified
Full CI; a browser with a signed-in owner; the assistant with a real model; the older controls listed above; the signed copy with a real seal.

## Test it yourself
1. `node --import tsx --test test/unit/linked-paper.test.ts` (ten seconds): form, drafter, refusals, exact sums, old bytes.
2. By clicking, in the demo: build a job, sections with a price and a link to the job, a total on the job. Customize, Document templates, Job: open "Records that link here", choose Name and Price, add up Price; under "Under the tables" choose the total. Approve, make live, open a job, Files, Generate PDF.
3. Take the right to read sections from a role and press Generate PDF: it names what is missing and makes nothing; press again and the paper has no sections and no total.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/linked-paper-clicks.test.ts` does 2 and 3 (about three minutes).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PAPERS-LINKED-1", "base": "b07ff7aaaaa54553c9973ec4a59f6859f9876520", "head": "4b9bcf4d1d230f11e6adb4361d792248f4e81742", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "apps/web/src/document-http.ts", "apps/web/src/surface-client.ts", "db/migrations/0304_papers_linked.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/document-template-schema.ts", "packages/canonical-model/src/linked-paper.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/document-templates.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/document-template-draft.ts", "packages/customization/src/linked-paper-words.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/document-attachments.ts", "packages/postgres-provider/src/document-linked-sources.ts", "packages/postgres-provider/src/document-pdf-worker.ts", "packages/postgres-provider/src/document-pdf.ts", "packages/postgres-provider/src/document-template-sources.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/runtime/src/document-gateway.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BATCH-266.expected-red.json", "test/evidence/BATCH-268.expected-red.json", "test/evidence/DOC-GRANTS-1.expected-red.json", "test/evidence/DOCS-1.expected-red.json", "test/evidence/PAPERS-LINKED-1.expected-red.json", "test/evidence/SIGNED-MOVE-1.expected-red.json", "test/evidence/X14-CUSTOMER-LINKS-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/PAPERS-LINKED-1.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/linked-paper-design.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-kind-fields.json", "test/postgres/linked-paper-clicks.test.ts", "test/postgres/linked-paper-signed.test.ts", "test/postgres/linked-paper.test.ts", "test/unit/linked-paper.test.ts"], "symbols": [{"path": "packages/canonical-model/src/linked-paper.ts", "name": "paperFieldIds"}, {"path": "packages/canonical-model/src/linked-paper.ts", "name": "printsLinkedRecords"}, {"path": "packages/postgres-provider/src/document-linked-sources.ts", "name": "linkedPaperReader"}, {"path": "packages/customization/src/linked-paper-words.ts", "name": "partlySeenFigures"}]}
```
