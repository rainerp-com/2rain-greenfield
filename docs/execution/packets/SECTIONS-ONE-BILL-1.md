# SECTIONS-ONE-BILL-1 — A job in sections: one draft, one press, one amount on order, one margin

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/SECTIONS-ONE-BILL-1` from `packet/BATCH-270` at 50bda0f31, with `packet/PROOF-2` (ecbc34573: tests and lists only) merged, because this packet turns its TODAY WRONG tests of MAKE 11, 27, 28, 33. Critical: money and migration 0308 (0304 on its branch). No permission, role, ledger account, tax rule, option, reader or dependency.

## Review round 1 (REVISE at 37348577c), closed here
- **B1, true:** a credit was not in the margin. What issued credit notes took back of the invoice lines comes off once, posted to the record or not: 600.00 less 100.00 credited is 287.50; credit void 387.50; credited in full -212.50 (PostgreSQL and unit).
- **B2, true:** a part whose cost is not in the books leaves no margin, with the reason; a put back that waits to post is said.
- **Ruling, copying tasks:** the press for all never goes further than the section's own button. Who may not press that one, or where its stage refuses it: left out, named with the reason, before the yes.
- **Also:** a draft is joined only when ALL its shares belong to the same record above; a cancelled record that comes back is asked of the database on every move, whatever today's design calls the stage; a press and a list say what of other records stands on the draft and is issued too, with the amount; a draft others can join keeps no amount in its name; a list locks the draft its shares may join; an order not sent yet shows no amount; a bill amount in another currency is neither taken off nor converted; a line typed on another invoice for the record is counted.
- **Left, listed:** a section that already has a draft of its own keeps it, so the order of presses decides between one bill and two (nothing is billed twice); the renamed columns reach every company that has those tables.
- **Round 2: ACCEPT at 00d525434** (a93d9ddb0). Its two small points are done, each with a unit test: revenue that a journal took away counts (600.00 and a journal of -50.00 is 550.00; an invoice line that is not in the books as income still takes nothing off the rest), and an order billed in another currency without a quantity shows "Billed in another currency" and is named beside the sum as left out.

## What was wrong, what a person sees now
| MAKE | Before | Now |
|---|---|---|
| 33 | three sections in shares: three drafts | one draft: 2,400.00 + 1,500.00 = 3,900.00, + 700.00 = 4,600.00; pressed again 4,600.00; issued, receivable 4,600.00; void, billed again once |
| 11 | 3 work orders with 0 tasks; nothing after a cancel | 2 with 2 and 1 tasks; "Nothing is made for Notes: there are no lines to copy."; cancelled, the press works again, once |
| 27 | "1 EA on order" | CAD 102.00 "Still to deliver or bill", and one sum for each currency |
| 28 | -127.00, 473.00 and -212.50 | one table: billed 600.00, posted cost 127.00, labour 85.50, all cost 212.50, margin 387.50; parts back 416.50 |

## Claims
1. **One draft for the sections of one job** (`docgen-bill.ts`, `record-above.ts`). A press that bills in shares and has no draft of its own record joins the oldest live draft of the same customer, currency, company and kind of bill that already bills a share of a record belonging to the SAME record above, and says so. Two jobs of one customer keep two drafts; a record that belongs to nothing is billed as before (`billed-shares` unchanged). A draft typed by hand, of whole lines, of time or of a price rule is never joined, an issued one neither.
2. **"Belongs to"** is the owner's own design, never a name, as in BILLED-STANDS-1: the record above has an action that waits for the records that link to it, a press that makes something for each of them, or they are kept as agreed with it.
3. **Two people at once: one draft.** One key names that record above; it is taken after the record's own keys, and with the other keys by a list of steps (`step-locks.ts`).
4. **One press copies what each record's own button copies** (`docgen-copied-lines.ts`): its lines, and header values the press does not map. The preview names each record with its number of lines, and those that get none, with the reason. It is read from the design in use: without such a button everything is as before.
5. **Cancelled makes room** (0308), for this press, the record's own button and one for each line. Only a cancelled END counts, by the marks the bill buttons use: no action leaves the stage and the owner marked it. The database works that out itself in the live release; a finished record, or an end nobody marked, is never let go. If a later design lets a cancelled one be taken up again, that is refused while another stands.
6. **On order, as an amount** (`ordered-for-amount.ts`): the order line's own amount for what no issued supplier bill that names the line or its arrival has charged. A draft or void bill takes nothing off; of a closed order only what arrived counts; an order not sent yet is in no sum. Every price and bill is read with the person's own rights: "Not shown to you", never 0.
7. **One margin** (`marginWords`): what was invoiced less what credit notes took back of those lines, and other revenue posted to the record, less posted cost and labour. An invoice line posted to the record counts once. A credit that names no invoice line is not in it, and the page says so. The posted figures stand above it as "Posted to this record", without a margin. No margin, with the reason, when a part of it (invoices, credits, cost, labour) is kept from the person, an hour has no rate or a part has no cost. A record type without billing and without pay rates shows what it showed.

## Live work this can change or stop
- **Refused, new:** taking up a cancelled record again after another was made in its place (only where a design has such an action; the sentence names the way out).
- **Refused, new:** the press for many, when every linked record's own button would copy nothing, refuse the stage or is not this person's. Before, it made empty records.
- A person who sees posted cost but not labour no longer reads a posted margin beside it: it left the labour out.
- A linked STEP that makes a record can make another one after a cancel; a person confirms it. A company rule still counts a cancelled one (`company-rule-raised.ts`, unchanged): nothing new by itself.

## Decisions
- A bill that names only the job and no line of the order (MAKE 27's own bill of 98.00) cannot be matched to the order: the 102.00 stands until the order is closed, and the sentence under the table says so. A bill line without a quantity takes its amount off.
- The table with linked records keeps its column, now called "Invoiced less posted cost": labour of other records is not in it.
- Two own buttons that copy into two different line tables: the first one's table is copied, the press says what is not.
- More than 25 orders or bills for one record: no amount, rather than a part of one.
- 0304 restates `docgen_release_raised` (0160) and `docgen_restore_raised` (0274) from their last text.

## Controls (`test/evidence/SECTIONS-ONE-BILL-1.expected-red.json`, 22; each red for its declared reason, then restored green)
- Drafts: `sob-drafts-apart`, `sob-two-at-once`, `sob-two-jobs-one-draft`, `sob-typed-draft-joined`, `sob-another-customers-draft`, `sob-mixed-draft-joined`, `sob-others-issued-silently`.
- Work orders: `sob-lines-not-copied`, `sob-wider-than-own-button`, `sob-stage-of-own-button`, `sob-ended-is-cancelled`, `sob-room-by-any-end`, `sob-back-beside-another`.
- Amounts: `sob-void-bill-counts`, `sob-amount-told`, `sob-labour-not-in-margin`, `sob-revenue-twice`, `sob-credit-forgotten`, `sob-voided-credit-counts`, `sob-part-without-cost`, `sob-hidden-labour-in-margin`, `sob-hidden-credit-in-margin`.
- Older ones whose text moved, re-pointed: BATCH-256 `batch-256-billed-time-said-left-out`; BUILTIN-LINKS-2 `bl2-line-unit-checked-at-the-press`; DOCUMENT-FROM-SOURCE-1 `dfs-line-company-dropped`, `dfs-shortfall-not-subtracted`; X5-DOCGEN-1 `docgen1-line-cap-cut`, `docgen1-line-link-dropped`; X5-DOCGEN-3 `docgen3-restore-reraise-allowed`, `docgen3-release-live`, `docgen3-release-table-untied`; MANY-MAKERS-1 `mm-restored-beside`: ten, red and restored. `docgen3-release-table-untied` first survived: 0304 reads the type's own table itself, a second lock behind the first, so its mutant now takes both away.
- They ran on 00d525434 or later; what changed after it is the margin and on-order words, tests and control entries.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8, the machine's Chromium)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (7,222 entries): clean.
- **PostgreSQL:** 65 files, 463 tests, 0 failed, among them `sections-one-bill` 6, `-rules` 6, `sections-job-cost` 5, `sections-job-credits` 4 (all four again on the last code), `sections-cancelled-again` 4, `proof2-make-build` 19, `billed-shares` 14, `docgen-bill` 21, `docgen-raise` 27. Clicked in Chromium: `sections-one-bill-clicks` 3, four `owner-clicks`/`whole-shop` journeys and the repair one. Most ran on 00d525434.
- **Two more files have red tests, the same on the base without this packet** (fba7fbc28): `proof2-make-contract` 23 passed, 2 failed (MAKE 34, 35); `proof2-repair-records` 18 passed, 1 failed (S2 g, h).
- **Unit, full:** 6,360 passed, 10 failed, the same 10 on the base: `merge-points-at` 1, `part-pairs` 3, `customization-ai-draft-slice2` 1, `fixed-asset-depreciation` 1, `proof2-refusals` 2, `steps-that-stay` 1, `learn-tour` 1.
- **Architecture:** 429 passed, 7 failed: six need a real Docker or a user who is not root, one (`proof2-finish-undone-while-out` names 0288, live in 0299) is red on the base too.

- **Customer B** (`company-rule-pins.json`): one new clause in the approver's text, compared word for word: "...; once that is archived, or cancelled for good, it makes another."

## For the join
- `db/schema.snapshot.json` is generated on 304 migrations; the base's own was behind its migrations (961 lines), so most of that change is not this packet's.
- 0304 is taken by other lanes too: renumber it, and re-point the controls that name it (this packet's, X5-DOCGEN-3, MANY-MAKERS-1).
- BILLED-STANDS-1 changes `docgen-bill.ts` too and walks the same links downwards (`belonging`); `record-above.ts` walks them upwards. One of the two should end up as the shared one.
- **Red on the base without this packet**, left for the join of PROOF-2 and BATCH-270: MAKE 34 (batch 270 bills shares onto a taxed bill), MAKE 35 (it has the credit limit rule), S2 g, h (a credit by line is offered now), the ten unit tests and the control of 0288 above.
- Tests that read the profit panel of a record type with billing or pay rates now read "Posted to this record"; without either the table is as it was; the new "Margin" table has other columns.

## Not verified
- Hosted CI and the full matrix; phone width; a real model call.
- A credit of an invoice line that is itself posted to the record: no form of Customize makes one, so only its arithmetic is tested. No button writes the record onto the invoice line it drafts, so the posted case is set up by the test.
- "Received in part, then closed" of an order is tested as arithmetic, not on PostgreSQL.

## Test it yourself
1. Agree a job with three sections of which two have tasks. Press "Make work orders": two are named with their lines, the third is said to get none. Confirm, cancel both, press again.
2. Bill two sections up to 100 %: the second says it was added to the draft. Bill a section of another job of that customer: a draft of its own.
3. Order outside work for a line of a work order: its page says CAD 102.00 still to deliver or bill. Read "Margin" on the same page.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/sections-one-bill.test.ts` (two minutes); `sections-job-cost`, `sections-cancelled-again`, `sections-one-bill-clicks`.
