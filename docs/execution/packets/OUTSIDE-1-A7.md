# OUTSIDE-1-A7 — "A fixed amount, or an amount of the record, is paid", before any step

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A7` from packet/OUTSIDE-1-A1 at eb97c080cb. Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A7) and 17. Critical: money.

**After the read (claude/review-OUTSIDE-1-A7-code-1).** Both musts, the ruling on the share and the shoulds are cured; what was run stands under Proof. Nothing is left open.

## FOR THE OWNER
- **The share of GOING-OUT-1 changes in one point, a cure of an older fault (commit f00d809403, by itself):** a write-off, or a credit that names no line, no longer counts as paid. It lowers what the bill comes to, as a credit of its lines does: billed 1,000.00, credited 500.00: nothing paid is 0 %, 250.00 is 50 %, 500.00 is 100 %; a bill credited or written off whole leaves nothing to pay. No older test changed for it, for none had such a credit. Every other answer of the share stays, held money from a credit note too.
- **New functions in the database, tables, logins, rights and settings: none.** No migration; the picture of the database is the same to the byte.
- **What it does:** an action waits until so much is paid for its record: a fixed amount ("500.00 CAD before it is confirmed"), or the amount a money field of the record holds ("the deposit asked"). It counts what was paid on the bills of the record and the money held for it, so it works before there is a bill, and on a type that nothing bills at all. It reads the books and books nothing.
- **What stays closed:** all of it, in the real sign-in, by the word `billsPaid` under `guardMove`, which is closed already, in the worker and in the database, alone and in a set. The amount is a choice inside that kind and has no word of its own: **whoever opens `billsPaid` one day opens the amount with it**, so that review has to read this piece too.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action that waits until its bills are paid (`guardMove`, `billsPaid`), widened by one member; yes, on every record type from which a customer is billed or for which money is held, by the form or by the assistant. No new kind, page or button. Nothing names a type; the tests stand on jobs, plonks and visits.

## What was reused, what is new
- **What is paid is asked of its one place,** `readPaid` in `bills-paid-fact.ts`, under the lock it takes there. It only says more of what it found (whose money it is, which lines are the record's); it tells apart what money that came in (`isMoneyReceived`), a credit of lines and everything else took off a bill. The tax of lines is asked of `tax_credit_fit` (0297), which the same login may call already: the reckoning a credit of just those lines would get, from what was stored at the issue. The money fields are those a credit limit can name; the hand-over, the letting go with a reason, `askedWhen` and the page before the press came with the kind.
- **New files:** `paid-amount-schema.ts`, `paid-amount.ts`, `paid-amount-fact.ts`, `paid-amount-draft.ts`, `paid-amount-form.ts`. In the shared lists of kinds one line each. Reader rung 312 (provisional; above A1's).
- **A rule without an amount keeps every byte and every answer.**

## Rules
- **Counts:** money that came in and is used on the record's issued bills, never more than its lines there still come to with their tax; money held for it, of the kinds the rule ticks, as far as a payment still funds it.
- **Does not count:** a payment taken back; a refund and money let go again; money used on another record's bill; a write-off and a credit note of any kind, on a bill or held; what was paid for lines that were credited since; a bill in draft (it is no hindrance either); money of anybody who is not the customer the record names (by the link its bill button or price rule uses, which the approver reads by its name, else any link to the customer type; where the record has no such link, what is held for it counts; where the link is empty, nothing does, and the refusal says so); money in another currency.
- **Currencies:** compared within one currency only, never converted. BATCH-299 brings amounts in more than one: nothing here adds two.
- **To the cent and below:** exact decimals, nothing is rounded; a missing part of a cent is missing.
- **The same money for two.** As it is today: held money names one record, so two records never lean on it; bills and held money are held still from the question to the end of the action, and of two at once one is told to try again. The share looks at a bill of several records whole, for both sides grow alike. For a fixed amount that would let one payment carry two records, so here such a bill is paid for the others first: their lines with their tax, less what was credited on those. Only what is left counts, so with one bill for two records the first may wait until both are paid. A credit that names no line stands against each of them, and the refusal says so. Where nothing is owed and no such credit stands, its own lines with their tax count, so a cent of rounding is missing for neither. For two actions of the same record the same money counts twice, as with the share: it says how much is paid so far and uses nothing up. The approver reads both.
- **The field** empty, below nothing or without a currency: refused in words. 0.00 asks for nothing. It is read as the action leaves it.
- **Who is told:** the figures only to somebody who may read the bills, the money held and the record with that amount; anybody else reads that it is not paid. Customize already refuses to hide a field that a rule on an action names, in either order; a price or cost that is kept from somebody is asked about besides.
- **In Customize:** a share or an amount, never both; a fixed amount above 0.00 with a known currency; the currency is never guessed, and one typed beside a field is refused.
- **By a workflow, the clock, the assistant or many at once:** refused alike, in the one place every move goes through. Letting one go needs its own page, as before.

## For the joiner
- **The one function A2's reader calls for this kind:** `RECORD_FACT_ANSWERS.billsPaid` (`billsPaidFact`), as it does already; the amount is answered inside it. In `billsPaidAnswer` keep A2's `hold = holdsStill(asked)`. The amount's field, its currency and the customer links stand in the compiled condition, and the record's own get in `recordFactReads`, so A2 finds what it rests on. Its words "Its bills are paid as far as they have to be" want a second branch where `one.amount` is set: "CAD 500.00 is paid", or "What “Asked” says is paid". For a stranger the kind stays "no".
- With A3 and A4: `move-condition-schema.ts`, `reader-rungs.ts`, `document-posting-engines.ts` one line each, `ai-draft-kinds.ts` untouched; the two pins of `customerBWords` (`schema`, `words`) anew.
- **Changed beside it:** a type whose bills are made by a button that collects (`documentGenerations`, `collect`) was meant to be offered "only when it is paid" and was not, for the button was looked up by a name it does not have. It is offered now, share and all.
- **Red on A1 already, not touched here:** `g16-linked-reads-s2`, "no reader of a change document ...": A1's `asked-of-last.ts` is missing from its list (seen red on eb97c080cb).

## Proof
- `test/postgres/paid-amount.test.ts` (13 cases on made-up types): before a bill and to the cent; let go, used elsewhere, taken back; another customer, none, another currency; empty, below nothing, 0.00; a type that nothing bills; two visits on one bill; two at once; letting go; who may read neither the money nor the record.
- **New after the read:** `paid-amount-credits` (9): written off, an ordinary credit, a line credit, each with a part paid; paid and then credited; the line of the other record, and its own; a credit that names no line; a credit that is held; money in another company; the share. `paid-amount-taxed` (4): the price with tax, a cent of rounding, the other one credited with its tax, two codes on one bill. `paid-amount-workflow` (2): a company's workflow proposes the action, and the yes of a person is refused while it is not paid. Seen on 8541221128 first: 7 of the 9 and all 4 red there; the line credit and the other company held already.
- `paid-amount-clicks`: by clicking in Chromium. `test/unit/paid-amount.test.ts` (9): form, assistant and approver alike, every refusal, the payer of a price rule, closed, old bytes.
- **Controls, run red and restored:** the eight from before, `pa-taken-back` and `pa-two-records` where their lines stand now; new: `pa-only-money`, `pa-share-credit`, `pa-held-credit`, `pa-credited-lines`, `pa-loose-credit`, `pa-other-company`, `pa-tax-of-lines`, `pa-price-rule-payer`; and `going-out-credit-is-no-payment`, whose formula grew. 17 in all.
- **Green in the sandbox:** both type projects, eslint and prettier of the changed files, `regen-shared --check`, all control texts, document names; the five files of this piece; its neighbours `going-out-paid`, `-stock`, `-late`, `-far-dates`, `asked-when-paid`, `credit-limit`, `credit-limit-again`, `one-order-every-bill`, `books-gaps-write-off`; the 109 unit files that name these parts or the form; `test/architecture` whole but for what the sandbox lacks. No migration, so grants, migrations and logins were not run.
- **Suites:** the three new PostgreSQL files stand in a suite of their own, 881 (provisional), for 879 and 880 have no room.
- **Red by the sandbox, not by this:** in `test/architecture`, run whole, three of `dependency-boundaries` and one of `repository-hygiene` want a real Docker, two of `ci-checkout` the whole history, two of `test-lock-observability` a user who is not root. Three more were red by this, are cured, and their files are green again.
- **Time, before and after:** a refused press with a share 71 and 62 ms; with an amount 71 to 78 ms, after the read 87 ms beside other tests. The page of Customize for that company 468 and 473 ms, 816 and 817 KB.

## Limits
- Credits of lines are read to the cent, as their one reader gives them.
- A payment on a bill whose lines were credited after it counts only for what is left of them, also while the customer's credit is still open.
- One rule of this kind stands on an action: a share and an amount together are not asked there.
- A fixed amount stays what it is where the bills come to less; the approver reads it, and somebody may let one go.
- The share goes on counting held money by the record it is held for, whoever paid it: its answers are kept to the letter.

## Test it yourself
In Customize as the demo manager, "Rule on an action: only when it is paid", choose an action, type 500.00 and CAD, tick the money held that counts, approve, and press the action on a record without a bill: once as it is, once with 500.00 held for it.
