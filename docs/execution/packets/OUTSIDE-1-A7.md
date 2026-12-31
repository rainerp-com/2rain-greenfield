# OUTSIDE-1-A7 — "A fixed amount, or an amount of the record, is paid", before any step

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A7` from packet/OUTSIDE-1-A1 at eb97c080cb. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A7) and 17. Critical: money.

## FOR THE OWNER
- **New functions in the database, tables, logins, rights and settings: none.** No migration; the picture of the database is the same to the byte.
- **What it does:** an action waits until so much is paid for its record: a fixed amount ("500.00 CAD before it is confirmed"), or the amount a money field of the record holds ("the deposit asked"). It counts what was paid on the bills of the record and the money held for it, so it works before there is a bill, and on a type that nothing bills at all. It reads the books and books nothing.
- **What stays closed:** all of it, in the real sign-in, by the word `billsPaid` under `guardMove`, which is closed already, in the worker and in the database, alone and in a set. The amount is a choice inside that kind and has no word of its own: **whoever opens `billsPaid` one day opens the amount with it**, so that review has to read this piece too.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action that waits until its bills are paid (`guardMove`, `billsPaid`), widened by one member; yes, on every record type from which a customer is billed or for which money is held, by the form or by the assistant. No new kind, page or button. Nothing names a type; the tests stand on jobs, plonks and visits.

## What was reused, what is new
- **What is paid is asked of its one place,** `readPaid` in `bills-paid-fact.ts`, under the lock it takes there. It only says more of what it found (whose money it is, which lines are the record's); what was paid on a bill is one function, `paidOn`, for the share and for the amount. The money fields are those a credit limit can name; the hand-over, the letting go with a reason, `askedWhen` and the page before the press came with the kind.
- **New files:** `paid-amount-schema.ts`, `paid-amount.ts`, `paid-amount-fact.ts`, `paid-amount-draft.ts`, `paid-amount-form.ts`. In the shared lists of kinds one line each. Reader rung 312 (provisional; above A1's).
- **A rule without an amount keeps every byte and every answer.**

## Rules
- **Counts:** payments used on the record's issued bills; money held for it, of the kinds the rule ticks, as far as its payment still funds it.
- **Does not count:** a payment taken back; a refund and money let go again; money used on another record's bill; a credit note; a bill in draft (it is no hindrance either); money of anybody who is not the customer the record names (by the link its bill button uses, else any link to the customer type; where the record has no such link, what is held for it counts; where the link is empty, nothing does); money in another currency.
- **Currencies:** compared within one currency only, never converted. BATCH-299 brings amounts in more than one: nothing here adds two.
- **To the cent and below:** exact decimals, nothing is rounded; a missing part of a cent is missing.
- **The same money for two.** As it is today: held money names one record, so two records never lean on it; bills and held money are held still from the question to the end of the action, and of two at once one is told to try again. The share looks at a bill of several records whole, for both sides grow alike. For a fixed amount that would let one payment carry two records, so here such a bill is paid for the others first, and only what is left counts. That is strict: with one bill for two records, the first may wait until both are paid. For two actions of the same record the same money counts twice, as with the share: it says how much is paid so far and uses nothing up. The approver reads both.
- **The field** empty, below nothing or without a currency: refused in words. 0.00 asks for nothing. It is read as the action leaves it.
- **Who is told:** the figures only to somebody who may read the bills, the money held and the record with that amount; anybody else reads that it is not paid. Customize already refuses to hide a field that a rule on an action names, in either order; a price or cost that is kept from somebody is asked about besides.
- **In Customize:** a share or an amount, never both; a fixed amount above 0.00 with a known currency; the currency is never guessed.
- **By a workflow, the clock, the assistant or many at once:** refused alike, in the one place every move goes through. Letting one go needs its own page, as before.

## For the joiner
- **The one function A2's reader calls for this kind:** `RECORD_FACT_ANSWERS.billsPaid` (`billsPaidFact`), as it does already; the amount is answered inside it. In `billsPaidAnswer` keep A2's `hold = holdsStill(asked)`. The amount's field, its currency and the customer links stand in the compiled condition, and the record's own get in `recordFactReads`, so A2 finds what it rests on. Its words "Its bills are paid as far as they have to be" want a second branch where `one.amount` is set: "CAD 500.00 is paid", or "What “Asked” says is paid". For a stranger the kind stays "no".
- With A3 and A4: `move-condition-schema.ts`, `reader-rungs.ts`, `document-posting-engines.ts` one line each, `ai-draft-kinds.ts` untouched; the two pins of `customerBWords` (`schema`, `words`) anew.
- **Changed beside it:** a type whose bills are made by a button that collects (`documentGenerations`, `collect`) was meant to be offered "only when it is paid" and was not, for the button was looked up by a name it does not have. It is offered now, share and all.
- **Red on A1 already, not touched here:** `g16-linked-reads-s2`, "no reader of a change document ...": A1's `asked-of-last.ts` is missing from its list (seen red on eb97c080cb).

## Proof
- `test/postgres/paid-amount.test.ts` (13 cases on made-up types): before a bill and to the cent; money let go and used elsewhere; taken back before the action and before the hand-over; held money used on its own bill counts once; another customer; no customer; another currency; empty, below nothing, 0.00; a type that nothing bills; two visits on one bill; two at once; letting go by the figures read; who may read neither the money nor the record.
- `test/postgres/paid-amount-clicks.test.ts`: said by clicking in Chromium, approved, put live, refused, then paid. `test/unit/paid-amount.test.ts` (8): form, assistant and approver alike, every refusal, closed, old bytes.
- **Controls, all run red and restored:** `pa-another-customer`, `pa-another-currency`, `pa-taken-back` (the row's), `pa-two-records`, `pa-half-a-cent`, `pa-empty-amount`, `pa-amount-told`, `pa-let-go-for-less`; and two of GOING-OUT-1 that name their lines where they stand now, `going-out-credit-is-no-payment`, `going-out-figures-only-to-readers`.
- **Green in the sandbox:** both type projects, the build with its declarations, eslint whole, prettier of the changed files, `regen-shared --check`, all control texts, language coverage, boundaries, document names; 159 unit, integration and compiler files that touch what changed; 25 PostgreSQL files, among them all of going out, asked only when, credit limit, money held, own names, trust-substrate. No migration, so grants, migrations and logins were not run.
- **Red by the sandbox, not by this:** in `test/architecture`, run whole, three of `dependency-boundaries` and one of `repository-hygiene` want a real Docker, two of `ci-checkout` the whole history, two of `test-lock-observability` a user who is not root. Three more were red by this, are cured, and their files are green again.
- **Time, before and after:** a refused press with a share 71 and 62 ms; with an amount 71 to 78 ms. The page of Customize for that company 468 and 473 ms, 816 and 817 KB.

## Limits
- One rule of this kind stands on an action: a share and an amount together are not asked there.
- A fixed amount stays what it is where the bills come to less; the approver reads it, and somebody may let one go.
- The share goes on counting held money by the record it is held for, whoever paid it: its answers are kept to the letter.

## Test it yourself
In Customize as the demo manager, "Rule on an action: only when it is paid", choose an action, type 500.00 and CAD, tick the money held that counts, approve, and press the action on a record without a bill: once as it is, once with 500.00 held for it.
