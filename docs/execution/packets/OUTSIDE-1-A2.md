# OUTSIDE-1-A2 — "What this step still needs", on the page of any record

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A2` from packet/OUTSIDE-1-A1 at 1674b1d40a; its last step took in A1 at eb97c080c (CODE FINAL OUTSIDE-1-A1 AGAIN). Design: `docs/design-notes/OUTSIDE-1-SITE.md` on the branch packet/OUTSIDE-1-SITE (not on this one), sections 9, 16 (row A2) and 17. Critical: signing, money and rights, for a page now tells how such things stand.

## FOR THE OWNER
- **New tables, logins, rights and settings: none. New functions in the database: none.** One function that is there, `transition_guard_signature` (is the paper signed?), gets one branch: asked by a page that may write nothing, it does not hold the signature still. For every action it stays as it was (migration 0421, number provisional; the design said "no migration", but the only other way was a page that locks a signature while somebody signs it). The picture of the database differs in that one text alone.
- **What it does:** a company puts a part on the page of a record, "What “Send” still needs", with a heading of its own. It lists what the action asks: done, still needed and why, or filled in with the press.
- **What stays closed:** placing a part on a page is closed in the real sign-in already, whole, by the words `arrangeParts`, `placePart` and `removePart` of `addLayoutRevision`, in the worker and in the database. A set of a ready form has no place for such a change, and any other set is asked for its closed parts. This part is placed by nothing else, so it needed no word of its own. No page shows it until a company adds it.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The part of a record page (RECORD-PARTS-1) over the shared catalogue `engine-sources.ts`; yes, for every action of every record type that asks something, chosen by its name. No new block, page, button or kind of change. No type and no step is named in code; the tests stand on Zibbet, Quillon, Plonk and Gadget.

## After the read at 0456425dd8 (REVISE, three musts; the review: claude/review-OUTSIDE-1-A2-code-1)
Each was seen red on 0456425dd8 first, in `test/postgres/step-needs-kept.test.ts` and `parts-settled.test.ts`; the random comparison cannot see them.
- **1. "Own" is only this record and its own lines.** Another record of the same type, over a link of the type to itself, asks for the right to see them all, as a thing and behind "asked only when". `READS_ITSELF` names the kinds that read the record itself; a kind that is not named there is told only to somebody who sees every record.
- **2. Lines ask for their own right:** the lines of a linked record, lines that link here, and the agreed price with its amount, its mark and the bill it is on. **The same fault once more, found by the review's third should:** a total in "asked only when" told somebody without the lines whether they add up to more than an amount, and the page of the record keeps that total from them. It asks for the lines now.
- **3. What the press brings:** the values typed in with the request for an approval, the field an own step sets, and a total where the action writes a value or adds a line, are said to depend on the action.
- **The lock of a signature has a control of its own, but not the one proposed:** with the lock turned round, "void race" stays green, for a void holds the record as well and the action waits there. A new case in `signed-move.test.ts` asks the function itself: who may write holds the signature, who only looks does not. The migration is as it was.
- `asked-of-last.ts` stands on the list of `g16-linked-reads-s2`, with the assertion that it never names `changes`.
- **Controls, all run red and restored:** `sn-own-by-type`, `sn-own-when-by-type`, `sn-lines-of-the-linked`, `sn-lines-that-link-here`, `sn-total-of-lines`, `sn-agreed-price`, `sn-typed-in-for-a-yes`, `sn-own-step-sets`, `sn-own-step-adds`, `sn-an-action-holds`; and again `sn-told-by-the-thing`, `sn-told-by-what-is-left-out`, `sn-field-kept`, `sn-outside-by-silence`.
- **Run after the cures, green in the sandbox:** both type projects, eslint, prettier, `regen-shared --check`, all control texts, language coverage, document names; 16 PostgreSQL files: the three of this piece, the eight that ask the page before every press, `asked-when`, `links-agree`, `own-names`, `record-parts-rights`, `record-parts-made-up`; seven of the eight, and the last five, ran before the last cure (the total), which none of those that ask the page uses; some 110 unit tests that touch it; architecture file by file: red are only the three files that want a real Docker (`dependency-boundaries`, `repository-hygiene`, `test-lock-observability`). `preflight` as a whole was not run by itself.
- **Time, before and after the cures, on one machine:** the page with twelve things on the step 206 and 187 ms at 0456425dd8, 194 and 181 ms now; without them 97 to 110 ms. This machine is slower than the one the first figures below come from.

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
- **Red in the sandbox alone:** `tenant-completeness`, `repository-hygiene` and `test-lock-observability` want a real Docker, `ci-checkout` and `report-company-access` the whole history, two compile budgets an idle machine.

## Limits
- What the platform itself checks beside the company's rules (a clock on a finishing action, a hold, an approval, the right to press) is not listed: the page has other places for it.
- A person from whom a role keeps anything reads of a signature only that the company looks at it: what a paper was made from may be any record.
- What an own step of the action changes counts as "depends on the action" by its record type, and a total by any value the action writes, so sometimes more often than needed.
- A "when …, then …" whose "when" goes by a value typed in with the action, and a value worked out on the record from such a one, are told as the record stands before the press.
- A record type that all companies share, with a place for a signature: read in the code, not tried: the part would fail there and tell nothing.

## Test it yourself
In Customize as the demo manager choose the page of a record type whose action asks something, "Add", "What “…” still needs", approve. Open two records, one with and one without what it asks, then press the action on both.
