# ONE-COPY-4 — the booking options and the staff forms each do their common steps in one place

Status: BUILT (rides in the next batch, no pull request of its own)
CI tier: pull request
Tier: Critical (what a staff form's token stands for). No migration, right, screen or database function. RULE ZERO: no page, nothing to ask.
Asked by the owner on 30 December 2026: what is copied has to be cured and checked in every copy. Cut from bf3c8bf50d (ONE-COPY-1).

## Claims

1. `packages/customization/src/booking-slot-reads.ts` holds what twelve `booking-slot-*.ts` files each had: 59 copies of twelve small helpers, three of `heldBy`, ten of the order roles are offered in, two of the name of the correction right, and the first checks of six `roleProblem`s (0a967b899d). Every copy was taken out by a script that refuses unless its text equals the shared one; `heldBy`, the checks and the order were done by exact replacement.
2. `packages/postgres-provider/src/staff-draft-steps.ts` decides once what the preview token of a staff form stands for, and what Save draft and Send for review answer. Five forms use it: refund, approval, design, field, and a file's column (a1ad9798f7). Each still says its own change, its own two token names, whether it confirms the change, and which refusals it tells in words.
3. The five read the live design through one function, `activeStaffDefinition`, beside its SQL.
4. The tokens are the same bytes as before, so a preview opened before the release can still be saved after it.

## The one thing a person sees

On the approval form, Save draft pressed while a change is going live failed with an error page. The other forms were cured by GO-LIVE-WAIT-1 (batch 252); this one was made later and missed it. It now shows the same sentence ("A change is still going live. Try again in a minute."), and nothing is saved. `staff-approval-draft.test.ts` presses it on the real form.

## Not the same after all, and left apart

- `roleLabel` of losses (from the name of the return) and of stock (from a role, with the slot as the last resort).
- The later checks and the sentences of each `roleProblem`; `VERBS` of kind and of tasks.
- Which forms confirm the change: refund and approval always; field for a supplier settlement and for additions; design and a file's column never.
- Which refused saves are told in words: every one (design), the refused ones (approval), the two-steps label key (field), none (refund, a file's column).
- `staff-role-draft.ts` still has its own copy: DOOR-1 (batch 297), OUTSIDE-1-E1 and LOOK-ONLY-1 change it. `customize-screen.ts` is not touched: 34 branches change it.
- `customization-service.ts` and `staff-role-draft.ts` still run the read of claim 3 themselves.

## Proof

- Booking: the old files ran beside the new ones on twelve designs, and on eleven of them with one entity, operation, page, right or query taken out or retired, and with up to 16 more buttons on a page: 47,119 answers (offers, sentences, drafts, and the design after each change), no difference. One refusal never came up there, that a price rule cannot see pauses; `credit-ahead-customize` holds it.
- Forms: the ending of each form was cut out of the old and the new file and ran in 5,424 cases (each outcome and error of a save and of a request, with and without a review step, four tokens, five review tokens). Tokens equal everywhere. Three differences: the cure above; a form without a review step now tells such a refusal too, which the product never composes; and an outcome that is out of date but not `refused`, which the service never sends.
- `test/unit/staff-draft-steps.test.ts`: a token is good for one form, one change, one person, one release and one step.
- Twelve older controls name text that moved. Each points at its new place; none is dropped.

## Gates

On this laptop: the unit tests that name a changed file, all green, types of the changed files with all they import, lint, format, boundaries, names, regen; 9,035 control texts found.
On GitHub: thirteen PostgreSQL files at a1ad9798f7 (run 52858458813), twelve green and `staff-refund-draft` red for the test named under Read; that file green at f8d1611d37 (run 52859548075); the twelve moved controls at f8d1611d37, each red as it should be and green again (run 52859541632).
**Not run:** the rest of the PostgreSQL files, the compiler, integration and browser suites, and the whole type check. They run in the full run of the batch.

## Read

A fresh Opus reader read bf3c8bf50d..a1ad9798f7. Not accepted at first, for one test and no fault in the product: `staff-refund-draft.test.ts` builds the form without a review step and still expected the thrown error. Cured at f8d1611d37, with its two points on comments. The reader worked out all tokens of the five forms again (the same bytes), ran 1,350 booking comparisons on ten designs of its own (no difference), and confirmed the approval case (nothing saved, the sentence only to an author, the page says "Not saved") and the twelve controls. The orchestrator ruled the one visible case an improvement. Known limits: the unit test uses an invented form, and the database step covers the refusal while a change goes live, not the page around it.
