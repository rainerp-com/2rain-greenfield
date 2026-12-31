Verdict: ACCEPT
ca7cff7ee27e2abc8efd26dcbfb85e94dd8210d9

Read with git only: `git diff 770d3a6c91..ca7cff7ee2`, the record, the design (`OUTSIDE-1-SITE.md`, sections 8, 9, 15, 16, 17), the three reads of that text and the conditions in the read of C5. No test and no control was run; what is said about them comes from reading them. `form.ts` below is `packages/canonical-model/src/outside-form.ts`.

RULE ZERO: held. One new block, which the design allows; no type, page or trade is named; the tests make up their types and take all four mixes of stages and lines.

## Musts

None. Nothing can be sent, the kind is closed in the real sign-in and in the database, and what an owner signs holds the form.

**But shoulds 1 and 2 are conditions for C8:** the desk must not decide "is the sending undone" by `outsideStanding` before should 1 is cured. This read does not accept that function for the sending.

## Shoulds

1. **What is missing is not always told (`outsideStanding`, form.ts:508-539).** It looks for a need by its kind and by what it is about, and takes "not found" for "all is well". Three cases are lost, each without a word:
   - **Words to agree to, always.** The form says they are about the ID of the words (form.ts, `askedBy`); the step's reader gives no `about` for that kind (`step-need-words.ts`, `case 'wordsAgreed'`). They never meet, so words nobody agreed to are neither missing nor unsure.
   - **"Looked".** The reader leaves `about` out there (`step-needs.ts`, `judgeNeeds`), so the branch for `looked` is never reached for something the stranger brings.
   - **Two rules that ask for the same field,** each with another "when ..., then ... is filled in". Both have the same kind and field, and only the first is looked at: if that one is met, the other is lost.

   Cure: keep the key of each need (the rule, or the place among the conditions; both sides have it) and match by that; a need that is not found, or of which it is not known whether it is asked, is `unsure`, unless the reader left it out as not asked. Draw words that are missing too: `drawOutsideForm` marks only fields. Test: each of the three, with the step's own reader on a real record.
2. **A value that a "when" goes by is signed by its name alone.** `outside-door.ts` signs what a field is made of only for the fields of the form and what the stranger brings (`fieldIds`). "Asked only when Total is over 100" stays signed when the calculation of Total changes, and then more or fewer people are asked than the owner said yes to. Cure: put `only.by` of each need among the fields whose making is signed. Test: change the calculation behind such a "when"; the form waits.
3. **A rule with "when ..., then ..." and also "asked only when ...".** `askedBy` then keeps only the second (`rule.askedWhen ? ... :`), so the first is not held against the costs and its field is not named to the owner. In the same way `bound` tells only the first "when" of two rules about one field. Cure: both, in `only.by` and in the words.
4. **Files: the owner's right to attach is not asked.** `outsideFormNeeds` asks the right to make the record and the line. With a place for files on the form, or brought by the step, somebody who may not attach files themselves can open one to strangers. Cure: add the right to upload and the one to attach to that type (`documents.ts`).
5. **A stranger may answer what decides whether they are asked.** When a need of the named step is the stranger's to bring, the field its "when" reads may stand on the form too, for the whole need is taken out before the gates are looked for (`without`). "Are you a company? Then your number" needs that, and what the company answers keeps its "when" closed, so I accept it. But it is wider than the words of S8-2, and neither the record nor the owner's terms say it. Cure: one line in the decisions, and one sentence in the terms: "They say themselves whether it is asked." A test in both directions.
6. **The yes that puts a record on a page for everyone** is added by its own ID, after `gateIds` has followed what values start from. What such a yes-or-no may be filled in from (a remembered choice, a value of the design) is not looked at. I did not establish that a made-up type reaches this. Cure: follow it like any other gate, and refuse where the design itself may fill in Yes on a new record.
7. **A test that holds nothing.** `outside-form.test.ts`, "Of the types the application ships, none ..." asserts only that each offered type has an ID. I read the shipped design: the sentence is true today, for none of its types belongs to one company. Assert that list, by comparing the offers with the made-up types.

## The migration (0452)

- Compared with the last texts in 0411. Each of the five anchors stands there exactly once, and the text stops where it does not. Changed in place, so owner, rights and the other lines stay. No table, login, right or grant.
- A form is held to its digest, to a stored type, and to a page that goes out. What was taken off and comes back needs a new yes. The terms without a form are as they were.
- **At the join:** 298 states `outside_decision_terms` whole again in `0448_outside_more.sql`. The anchor stands there once, so 0452 must come AFTER it. 0452 is also taken in 298 (`person_tells`) and in 303 (`plan_holds_closed`).

## What stays closed

- `declareOutsideForm` stands in `STAFF_KINDS_AFTER_OWN_REVIEW`; the installer's command refuses it, and the database admits a kind only by a row nobody has written.
- The preview has no form element, no address and a button that is off. It tells staff names of the design, no value of a record.
- `app-alone.ts` is byte for byte that of packet/BATCH-298 (blob 82a24c01fe). Not read again.

## The controls of the row

All stand and name the right reason: form unsigned, step unsigned, a gate, an amount, the price said, a "when" over a cost, met or not, a kind that does not say. "Met or not" is right: whether the company looks is told by the design alone.

The decisions in the record stay inside the design. Refusing a new gate in words, where the design says the form closes, is stricter, and the digest holds the other way in.

## For C7 and C8

- A part `form`, `dates` or `basket` goes out also while its form waits, as `records` does beside a view. The comment in `outside-door.ts` says otherwise. The site must ask for the form itself.
- A form counts as shown when only its dates or its basket stand on a page. C8 has to say whether that is enough to send.

## The owner's list

Complete against the migration: two functions say more, nothing new beside them. Add should 5 in a plain sentence.
