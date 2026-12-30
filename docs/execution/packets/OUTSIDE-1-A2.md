# OUTSIDE-1-A2 — "What this step still needs", on the page of any record

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A2` from packet/OUTSIDE-1-A1 at 1674b1d40a; its last step took in A1 at eb97c080c (CODE FINAL OUTSIDE-1-A1 AGAIN). Design: `OUTSIDE-1-SITE.md`, sections 9, 16 (row A2) and 17. Critical: signing, money and rights, for a page now tells how such things stand.

## FOR THE OWNER
- **New tables, logins, rights and settings: none. New functions in the database: none.** One function that is there, `transition_guard_signature` (is the paper signed?), gets one branch: asked by a page that may write nothing, it does not hold the signature still. For every action it stays as it was (migration 0421, number provisional; the design said "no migration", but the only other way was a page that locks a signature while somebody signs it). The picture of the database differs in that one text alone.
- **What it does:** a company puts a part on the page of a record, "What “Send” still needs", with a heading of its own. It lists what the action asks: done, still needed and why, or filled in with the press.
- **What stays closed:** placing a part on a page is closed in the real sign-in already, whole, by the words `arrangeParts`, `placePart` and `removePart` of `addLayoutRevision`, in the worker and in the database. A set of a ready form has no place for such a change, and any other set is asked for its closed parts. This part is placed by nothing else, so it needed no word of its own. No page shows it until a company adds it.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The part of a record page (RECORD-PARTS-1) over the shared catalogue `engine-sources.ts`; yes, for every action of every record type that asks something, chosen by its name. No new block, page, button or kind of change. No type and no step is named in code; the tests stand on Zibbet, Quillon, Plonk and Gadget.

## Before code
- **Carried by:** parts of a page, sources of one record, `RECORD_FACT_ANSWERS` (one function for each kind of condition), the check of guard rules, `rulesAsked` of A1.
- **New:** `step-needs.ts` and `step-needs-source.ts` (kinds; one source for each action), `step-needs.ts`, `step-need-words.ts` of the provider (what it rests on; asking; words), `engine-answers/needs.ts`.
- **Not built:** the checkout (C6), any button, anything for outsiders.

## How it works
- **One function for each kind,** asked by the action and by the page. The action asks under its lock, as before. The page asks with `looks`: the same answer, nothing held, in a transaction in which PostgreSQL refuses every write and every lock.
- **A later kind cannot be forgotten:** the list of kinds does not compile without it, and `step-needs.test.ts` is red while no test compares it with a real press.
- **What rests on something the reader may not see is not even asked.** One sentence, "Somebody of the company looks at this.", the same whether it is met or not and however many there are. What counts: the reads of the kind, whether they see every record or their own only, each field and link it is worked out from, names, cost and credit figures, papers behind a signature.
- **"Asked only when":** plainly not asked of this record, it does not stand there; a value behind it that the reader may not see, or that the action itself fills in, and the line says that it cannot be known.
- **For the checkout:** `broughtByOutside(kind)`: a text, number, date or choice filled in, a file, a line; "words agreed to" is reserved for A4. Any other kind, and one that says nothing, is no.
- A warning is no need and does not stand there. An action that was done, and a finished record, show nothing.

## Proof
- **Random designs:** `test/postgres/step-needs-random.test.ts`: six actions with every kind that needs no engine, with and without "asked only when", 45 records nobody chose; the page, then the press. A failure names its seed (`NEEDS_SEED`); run here with 20261230, 7 and 311226. The same file: what Ben may not read is changed unseen, and the page Ben opens says the same to the letter; all rows held by somebody else, and the page waits for nobody.
- **The engines:** `test/helpers/needs-beside.ts` asks the page before every press of eight older tests and compares: bills paid, credit limit, parts taken, billed and back, clocks, bookings, counts, signatures, files, lines. Each kind has to have stood both ways, or the file is red. Nothing of those tests changed but the call of it, and one action more for "back".
- **By clicking:** `test/postgres/step-needs-clicks.test.ts` in Chromium: the owner chooses "Send", twelve things stand on it, two records, and Ben.
- **Unit:** `test/unit/step-needs.test.ts` (6).
- **Found by it and cured:** five places held a row for a page that only looks; a place for files had no name.
- **Controls, all run red and restored:** `sn-kind-differs`, `sn-told-by-the-thing`, `sn-told-by-what-is-left-out` (the two of the row), `sn-field-kept`, `sn-outside-by-silence`. Eight older ones name a text that moved: `facts-reopened-at-the-same-moment`, `parts-slip-at-this-moment` and `signed-move-void-counts` were run red again; five on the signature were not, their text is the same. A control runs without the page beside it (`EXPECTED_RED_RUN`), for it states the red of its own claim alone.
- **Green in the sandbox:** after the merge: both type projects and the build, lint, prettier, `regen-shared --check`, all 9,035 control texts, document names, language coverage; PostgreSQL: the two files of this piece, asked-when, asked-when-signed, signed-move, migrations, going-out-paid, sell-home-shared. Before it, on the same code: the other five engine files, application-grants, trust-substrate, links-agree, own-names, record-parts-rights, record-parts-made-up, bill-first-same-paper, asked-when-paid, credit-limit-together, linked-paper-signed; some 200 unit, compiler and integration files that touch what changed (the whole suites are left to the full run); architecture whole.
- **Time:** the page of a record 89 ms, with twelve things on the step 124 ms (the middle of nine). The press is as it was.
- **Red here and not by this:** `g16-linked-reads-s2` ("no reader of a change document") is red on A1 as well: its new `asked-of-last.ts` is not on that test's list. For the joiner or A1. In the sandbox alone: `tenant-completeness`, `repository-hygiene` and `test-lock-observability` want a real Docker, `ci-checkout` and `report-company-access` the whole history, two compile budgets an idle machine.

## Limits
- What the platform itself checks beside the company's rules (a clock on a finishing action, a hold, an approval, the right to press) is not listed: the page has other places for it.
- A person from whom a role keeps anything reads of a signature only that the company looks at it: what a paper was made from may be any record.
- A choice or a stage that an own step of the action changes counts as "depends on the action" by its record type, so sometimes more often than needed.

## Test it yourself
In Customize as the demo manager choose the page of a record type whose action asks something, "Add", "What “…” still needs", approve. Open two records, one with and one without what it asks, then press the action on both.
