# OUTSIDE-1-A4 — "Agree to these words", on any step, kept with the words

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-A4` from `packet/OUTSIDE-1-A1` at 1674b1d40a; merged with it at eb97c080cb, where it is accepted. Design: `OUTSIDE-1-SITE.md`, sections 9, 13 (terms), 16 (row A4) and 17. Critical: who said yes to what.

## After the read (review `OUTSIDE-1-A4-code-1`, three musts, all cured; each test was red on 75ec6ec6c4 first)
1. **After the tick the last page no longer says that nobody agreed.** What a page only looks at beforehand (`previewMoveRefusal`) leaves out what the page itself still asks: the words, and also that the figures were read, for that second sentence hid the figures in the same way. A yes to figures goes along only when they stood on the page; the review of an action with steps likewise. Test: `words-agreed-paid.test.ts`. Controls: `wa-said-after-the-tick`, `wa-figures-not-shown`.
2. **A board asks for no yes to words.** It says that the action asks for them and where that is done, with the link to the record; no box, no Confirm, and nothing is said to be kept. A record they were agreed to for already moves on the board as before. Test: a card clicked in `words-agreed-clicks.test.ts`. Control: `wa-on-a-board`.
3. **A yes is kept with its company** (`wordsAgreed.<check number>.<company or none>`) and asked for with it. Test: one ID in two companies, in `words-agreed.test.ts` (an approved order, pressed by somebody of the second company; before, it went through) and `words-agreed-closed.test.ts`. Control: `wa-same-id-elsewhere`.
- **Shoulds:** (1) the history gives version and language too, and says where the kept words do not give their number; (2) the review of a Task refuses before its first step, also for a record the Task makes, and the assistant is told the same; (3) "not the text you were shown any more" is said only when a text was ticked that the action does not hold any more; (4) the comment at `onNoForm`.
- **Found on the way, older than this:** a refusal named the record by its ID alone, so with one ID in two companies it could say the name of the other company's record. One condition on the company was added there (`recordNames`, `own`).
- **Run after the read, all green:** both type projects; the five files of mine on PostgreSQL; 43 neighbours there (credit limit, going out, asked-when, boards, nothing-has-it, steps, approvals, held money, ticked rows, histories, signatures); 136 unit files that touch the changed code; lint, prettier, `regen-shared --check`, all control texts. The four new controls and the seven older ones that hang on changed lines were run red and restored; the closed-list controls were not touched and not run again. Preflight: `lock-observability` is red here as before (it wants a user who is not root); `learn-tour` was red because the button "Go on" of the words was missing in its list, and is cured. The full run on GitHub is still owed.

## FOR THE OWNER
- **New tables, logins, rights and settings: none. New functions in the database: none.** Two functions that are there, `staff_member_closed_part` and `staff_part_waits`, get one line more each, so that the database keeps this closed too, alone and inside a set of changes (migration 0421, number provisional). The picture of the database differs in those two texts alone. They give nobody anything.
- **What it does:** an action can ask "Agree to these words": your terms, a house rule. Whoever presses it reads the words, ticks a box that is never ticked beforehand, and only then goes on. The record keeps the very words, their check number, who agreed and when. Nobody can change that afterwards, also when you change the words.
- **What stays closed:** all of it, in the real sign-in, by the word `kind=wordsAgreed` under `guardMove`. No name opens it; that waits for a review of its own. Nobody from outside can agree to anything here.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? The rule on an action (`guardMove`), with one kind more; yes, on every record type with actions, by the form or by the assistant. No page, change kind, engine or source is new. The question before a yes is the platform's own step. The tests stand on Zibbet, Quillon and Kiln order.

## What was reused
- **The words and their digest: the one way of the signature papers.** The kind holds a `consent` as a signature slot does (ID, version, language, title, text), by the same schemas (moved to `consent-schema.ts`), and `consentDigest` makes the digest.
- **Who, when, unchangeable: the change document** that every action writes in its own transaction (0006), as the yes to never billing a rest is kept today. The yes is one entry in it with the whole words. The table of the signature papers wants a contact, a passkey and a paper, so staff do not fit; its table of texts needs a writer with a new right. Neither was needed. The document names who acted by kind and ID, so somebody outside has room there later.
- **Shown and carried:** a question page before the yes, as for a rest that is never billed; the ticked digests stand in the reviewed input, to which the confirmation is bound.
- **Read afterwards:** the block "Changes" of a record. Where a type does not show it, the approver of the rule reads how to switch it on; a yes given before that is then shown too.

## Rules
- **It is asked by that one action**, like a text or a number, and refused, never only warned of. It takes `askedWhen` like every other thing.
- **The digest covers the action, the version and the words.** A new text under the same title is the next version and asks anew; so does going back to an older text by a new change. Other titles stand beside it. The approver reads the new words and those until now.
- **One yes stands for that record** at that action until the words change, whoever presses later.
- **The words changed between the page and the press:** nothing is kept, nothing is done, the new words are shown with an empty box. Of two texts, one yes is none.
- **Nobody agrees for a person.** Only a press on the page carries a yes. A workflow, the clock, the assistant, an import, an app, a step of another action and a press on many rows are refused while nobody agreed, and told where it is done.
- **An approval** that was given stays good: what the presser agrees to is no part of what was approved.
- **Where the action writes, or its steps write, what the condition goes by**, the page shows the words in any case: a press is never refused for words its page did not show.

## Proof
- `test/unit/words-agreed.test.ts` (10); `test/postgres/words-agreed.test.ts` (10 cases: kept whole, unchangeable, two texts, what the action writes, other channels, a step, an approval, another company, one ID in two, a new text), `words-agreed-closed.test.ts` (both locks; a yes counts for its own record, type and words) and `words-agreed-clicks.test.ts` (Chromium: written in Customize, the empty box, two rows ticked at once, words changed before the last press, a card on a board), `words-agreed-paid.test.ts` (beside money) and `words-agreed-task.test.ts` (a Task).
- Controls, all run red and restored on the merged tree: `wa-other-words-kept` and `wa-another-company` (the two of the row), `wa-older-words-count`, `wa-nobody-agreed`, `wa-for-a-person`, `wa-another-record`, `wa-ticked-beforehand`, `wa-closed`, `wa-closed-in-a-set`, `wa-closed-sql`, `wa-closed-in-a-set-sql`.
- `staff_member_closed_part` is stated once more, from its last text, so the 21 older controls and `aw-row-in-the-database` of A1 that break a row of it name 0421 now; the last one was run red, of the others the text is the same.
- **Green in the sandbox:** both type projects, lint and prettier of the changed files, `regen-shared --check`, all control texts, language coverage (no new kind), the picture of the database made again; some 210 unit, compiler and integration files that touch rules on actions, the assistant, approvals or the closed parts (the whole suites are left to the full run); 35 PostgreSQL files, among them migrations, grants, trust-substrate, the outside visitor, signatures, approvals in steps, change history, billed work, credit and ticked rows. The neighbours ran before A1 was merged a second time; mine, all of `asked-when*` and the signature slots ran after it. Architecture whole; red here and not by this: `repository-hygiene`, `dependency-boundaries` and `test-lock-observability` want a real Docker or a user who is not root.
- **Found on the way and cured:** an approval that was given was lost when words were ticked, for it was bound to the whole input. And `asked-of-last.ts` of A1 was missing in the list of files that read change documents (`g16-linked-reads-s2`): one line added.
- **Time, before and after** (median of 25, two texts of 3,900 characters): a press without words 26 ms, with two yeses 30 ms; asking which words a page shows 11 ms, and 3 ms where an action has none. The page of Customize 497 and 503 KB.

## Limits
- Of several texts, one that is new is called changed if another one of the same action was ticked in an older version at that very moment.
- The platform refuses an ordinary press where two companies share a record ID; only an action with an approval says which company it means. There the third must could be reached.
- No rule can be taken off an action yet, so words can be changed and asked of fewer records, not taken off.
- The approver of an action that waits for an approval is not told of the words; the presser is.
- A record that is merged into another one takes no yes along: it is asked anew there.
- A yes stands in the history of a type only once the company switches "Changes" on; it is kept in any case.
- No run of a workflow or of the clock was tried whole: they come by their own channel to the same writer, which is tried for it.
- One text is in one language. At most 4,000 characters, as for a signature: longer terms are several texts, or a paper.

## Test it yourself
In Customize as the demo manager, "Rule on an action: ... asks to agree to your words": choose an action, give a title and a text, approve, put it live. Press the action on a record: the words stand there with an empty box. Switch "Changes" on for that type and read the yes on the page of the record.
