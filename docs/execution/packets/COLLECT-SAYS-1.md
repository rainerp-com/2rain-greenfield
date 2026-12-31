# COLLECT-SAYS-1 — Collect says what can be billed and no press finds

Status: BUILT
CI tier: pull request
Branch from `main` b8ffbb94c. Critical: money. No migration, right, role, setting or change kind. All names are invented. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button that collects records onto an invoice, on any record type a company makes; nothing is set. The tests use two made-up types (dives and refills).

## Before
Collect finds a record by its customer, its currency and the day it was earned. One where any of them was empty was dropped without a word: two hours approved for CAD 80.00 without a day were on no invoice, and alone the press said "Nothing new to collect for this customer and period."

## Now (`docgen-collect-blank.ts`, asked by `docgen-collect.ts`)
1. The press also looks for records that can be billed, are not archived, are on no bill or draft, and have an empty day, customer or currency. It bills none and says them, in the notes and instead of "Nothing new to collect", with the company's own names of field and stage: `“Dayless” is “Signed off” and has no “Dived on”, so it is on no bill. Fill in “Dived on” and collect again.`
2. An empty day or currency is told only for this customer. Without a customer: one sentence for all of them, with their number and at most three names. A line that this very press takes off its draft, because its day was emptied, is told too: it is on no bill from then on.
3. Work in another currency than the bill is told as well where its day is empty too, with where it belongs: "collect it on a bill in USD". **Work in another currency that HAS a day is not told**: two hours at USD 40.00, dated inside the period, for a customer billed in CAD, are named by no press, as before this packet.
4. **Rights:** by `PressSentence.about` and `readable`, as before; others read one plain sentence without a name or number, also of a stored note. Reading the type is reading each of its records: a role kept to its own records is refused beside such a button, in either order (tested).

## Limits and time
- Five in full over the whole press, the rest by number. In a refusal, which holds 600 characters, as many fewer as leave the sentences that count uncut (BATCH-296). Looked up: 50 of this customer and 50 without a customer for each record type, so that many of one kind never hide the other; beyond them "and more".
- **The press is 5 to 6 ms slower, about 12 percent.** 10,000 records of one customer, 20 without a day, the middle of 50 presses each way in turn, measured twice: 47.9 ms without the question and 53.8 with it; 47.3 and 52.7. Reading the table is 2.4 ms of it, the rest is trips to the database. No index: it would cost every save of every such type more than it gives here.

## Every other reader of the same declaration: none needed the helper
| Reader | What it does with an empty day, customer or currency |
|---|---|
| Collect for many customers at once; a workflow or clock that collects | There is none: `linked-step.ts` refuses Collect as a step ("Use their own button"). The one press is the only way. |
| Ready to bill (`ready-source.ts`) | Lists Bill buttons only, never what Collect bills. Nothing is dropped, nothing listed. |
| What it comes to so far | Reads price rules, not this declaration. |
| Merging two records (`record-merge-owed.ts`) | Goes by stage and bill alone, so such a record counts as still to bill. Right already. |
| Guard of what is billed, stages, money held (`docgen-invoiced-guard.ts`, `billed-stands.ts`, `held-worth.ts`) | Read stages or the type, not the day. Right already. |
| Bill, with a day it was earned (`docgen-bill.ts`) | Refuses the line by name: "has no date it was earned." Right already. |

## An earlier day than the period (nothing changed)
Two hours signed off 60 days ago, on no bill; the period begins 40 days ago. The press says "Nothing new to collect for this customer and period." **Nobody is told today**, here or anywhere else. A test holds it as it is.

## Checked here, on PostgreSQL 16 (no GitHub run was started)
- `collect-says`: eight tests, figures by hand (2 hours x 40.00 is 80.00): each of the three empty values beside good work and alone; the day filled in and then billed; another customer's, an archived and a not approved record (not named); on a draft and its day emptied (not named); without the right, also of one type out of two; limits.
- Ten controls, `collect-says-*`, red and restored by the runner. The one about rights found a fault of the first version, cured: that a type somebody may not read held more than fifty was told in the sentence about the other type.
- Green, 40 files (most ran before that one-line cure, which none of them meets): Collect and all that presses it (`billable-sources`, `billed-charge`, `rated-sources`, `customer-terms` and its steps, `priced-supply`, five of `invoice-words`, `approved-amount-billing`, `company-rule-press` and `-two-buttons`, `merge-owed`, `charges-together`, `starting-values-billed`, `line-prices-billed`, `proof3-cured`, `shop-several`, `payables`, three of the batches), `docgen-bill`, `docgen-raise`, both `ready-to-bill`, `time-billing`, six of `billing-*`, three of `generate-*`, `proof-repair-bill`, `own-pages-speed`.
- Both type projects, the build with its declarations, eslint, prettier, the names of shared code, preflight and `check-expected-red.sh`: green. `check-records.sh` reports nothing of this packet. All 58 architecture files too, but `repository-hygiene` (1) and `dependency-boundaries` (3), red here for want of a real Docker as in batch 292. `record-names.test.ts` admits the new read of a name, with its reason.
- **Not run:** the other billing files (they go by price rules and never reach Collect) and the whole suites.

**For the orchestrator.** Suite number 881 is provisional. To decide: whether an earlier day should be told too, and whether 5 to 6 ms on such a press is accepted.
