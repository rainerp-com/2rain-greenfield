# COST-LATER-1 — a hidden cost stays hidden after its button is gone, and on a kept paper

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/COST-LATER-1` from main `b4d5630f7b`. Critical, small: who sees a cost. **Grants: none.** No migration, SQL function, right, role, reader number or kind of change is new. Design read: ACCEPT at `d49911aac9` (`claude/review-COST-LATER-1-design`), both questions yes; its two points are built in.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** Nothing is built that a company sees as a part: one memory of old designs, which reads the one list `design-writes.ts`, and one question before a paper opens. Neither names a type, page or paper. The proof is on kilns, slips and tickets, made up in the test.

## The count for point 2
- **Papers shipped: 0.** The shipped design has no paper and the starters file has none; a company makes each in Customize.
- **Roles shipped: 2, touched: 0.** `Admin` holds all rights and notices nothing. `Mechanic/Driver` has one right, neither the files nor the tick.
- Touched are only roles a company makes itself that open files and read the company's own record, but not what is behind costs, or not the price lists, on a paper that prints such an amount.

## 1. What a step, button or fill copied before it was taken off
- A loaded design has `formerCopies` beside `formerStarts`: each copy a release that was really live made and today's does not, read by `design-writes.ts` from the old release itself (`former-starting-values.ts`). `agreed-prices.ts` follows them with today's own, so a record, list, search, sort, total, report, download and paper have it at once; so has a role a field is hidden from.
- The exceptions of COST-FOLLOW-1 are applied by the design that made the copy: nothing charged, nothing on an invoice but the amounts of a fill, only fields a company added. A copy today's design still makes is today's to judge.
- A calculation of an old release counts where today's design does not work out that field at all.
- **Read are** releases made by a kind of change that may write (`WRITING_KINDS`; `design-writes.test.ts` holds it to the list), and each that no change made.
- **Many designs.** Only the copies found are kept, never a release, and what two of them say once. Up to 20 unread releases are read at once. More are read aside, five in a transaction, and until then every number the company added is withheld from who may not read costs or price lists, never shown. **Measured with 500 such releases: the first load waited 0.33 s; all were read after 11.5 s, once after a start.** If reading fails it is logged, stays withheld, and is tried again at the next request.
- **Why, said in the open.** Under "Add fields" in Customize: `“Cost” of Slips: the step “Fire” copied an amount into it until <day and time>. What stands in it, and what is typed into it by hand, is still shown only to people who may see that amount. For an amount that others may see too, add a new field.` Customize has no form of one existing field, so it stands where the new field is made.
- That word is asked with and without the old copies, each under a memory of its own, so it also stands there in a company that changed or took off a starting value (code read, M1; `test/unit/design-writes.test.ts`, red before the cure).

## 2. A kept paper that prints an amount withheld from this person
- Whoever opens it by the right to files is asked for every field and figure on it, linked names included, by `fieldsWithheldFrom`, the one question behind every page. It opens if they may read all of it, or if their role also has the tick "May make and open papers of records it reads whole" for that type. The tick alone stays as its form says; that form now says what both together do.
- The sentence: `“<file>” prints an amount you may not see, so it does not open for you. The owner of your company can let your role open it: in Customize, “Staff role”, tick “May make and open papers of records it reads whole”.` For a record all companies share, which has no such tick: `Ask somebody who may see it, or the owner of your company to let your role see such amounts.`
- The list of files, the signature section and who signed stay as they are. Preview, download, the signed bundle, and an email that reads the paper as its sender, ask.
- What a ROLE hides stays refused, tick or not, as ROLE-PDF-1 decided. An added file opens as before.

## Decisions, one line each
- The file name in the sentence comes from the function that would have given the bytes, so nobody is told a name they could not open.
- The signed bundle is refused before its seal is looked at.

## Filed
- **For the orchestrator: a paper of linked records** (tables or figures through a link, linked names) is asked by the older rule of PAPERS-LINKED-1 first. It refused a withheld amount before this packet, with the tick too, in its own sentence, which names no file: "This paper shows something you may not see, so it does not open for you." That stays: opening it by the tick would give more than anybody has today.
- While old releases are still read aside, a TEXT a button once copied from the words "where a price came from" is shown for those seconds; only numbers are withheld meanwhile. Withholding every text would empty the names of all records.
- A link that sends a paper to a customer, made by somebody with the right to issue links but not to costs, stays as it is (design read, question 2).
- Releases with a change of a starting value, or made by no change, are read at once and never aside, as before this packet.

## Controls (`test/evidence/COST-LATER-1.expected-red.json`)
- New: `former-copy-stays-hidden`, `unread-releases-withhold`, `kept-paper-asks-what-it-prints`.
- Older, repaired because their line moved: `filled-cost-stays-withheld-on-an-invoice`, `read-scope-former-rule`; `added-line-tells-no-cost` and the first also make the new unit test red, and say so.
- All six run red and restored.

## What ran (sandbox, Node 22.22.2, PostgreSQL 16)
- **The proof, `test/postgres/kept-cost-later.test.ts`, 12 of 12 cases:** a step taken off; a button gone with the older release put back; an amount typed by hand; list, search, sort, page and report; the sentence in Customize; the paper by the right to files, with the tick beside it, and by the tick alone; an added photo; another customer and another company; more older releases than are read at once. A step that adds a line and a fill onto an invoice, taken off: `test/unit/design-writes.test.ts`.
- **The signed bundle:** `contract-signatures` 28, with the refusal and its sentence; there the question itself is answered by the test (a stub), for the first file proves it.
- **PostgreSQL neighbours, 0 failed:** `role-papers`, `role-papers-later`, `role-papers-email`, `linked-paper`, `linked-paper-signed`, `document-attachments`, `starting-values-withheld`, `-rights`, `-agreed`, `role-hidden-starts`, `role-reads`, `role-shown-prices`, `role-sends-prices`, `item-cost-hidden`, `added-line-costs`, `job-gaps-276`, `job-gaps-276-rights`, `customer-link-views`, `customize-release-switch`. They ran before two last small edits: the bundle is refused before its seal, and `outsideAnyRequest` moved to `request-context.ts`; the proof and `contract-signatures` ran after both.
- **After the code read's cure:** the proof again, 12 of 12; the unit files that ask `agreed-prices.ts`, `design-writes` 16 and three more 29; types, eslint and prettier.
- **Unit, compiler and integration files that name what was touched:** 897 and 1,784, 0 failed (190 files, not the whole suite).
- Types in both parts, eslint and prettier of changed files, `regen-shared --check`, `check-expected-red.sh`; `page-budget` once, green.
- Architecture, nine files: green but for the four that need a real Docker or a user who is not root (three "matrix pre-lock guard" and "refuses to start", and "matrix lock and legacy-process waits").

## Not verified
- The rest of the PostgreSQL set, integration, the browser and the pairs of blocks: GitHub's. The new shard is `postgres-859`, to be numbered again at the join.

## Test it yourself
1. Customize: let a step of a record open another one and copy an amount that starts from an item's standard cost. Press it once, and make a PDF that prints the amount.
2. Take the step off. Sign in as somebody who opens files but may not read supplier bills or arrivals: the amount is still named as not shown to you, and the PDF is listed but says why it does not open.
3. Under "Add fields" the owner reads why. Tick "May make and open papers…" on that role as well: the PDF opens.
