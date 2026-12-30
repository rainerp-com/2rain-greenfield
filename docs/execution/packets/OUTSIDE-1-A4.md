# OUTSIDE-1-A4 — "Agree to these words", on any step, kept with the words

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A4` from `packet/OUTSIDE-1-A1` at 1674b1d40a. Design: `OUTSIDE-1-SITE.md`, sections 9, 13 (terms), 16 (row A4) and 17. Critical: who said yes to what.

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
