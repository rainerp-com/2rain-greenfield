# OUTSIDE-1-A4 — "Agree to these words", on any step, kept with the words

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A4` from `packet/OUTSIDE-1-A1` at 1674b1d40a. Design: `OUTSIDE-1-SITE.md`, sections 9, 13 (terms), 16 (row A4) and 17. Critical: who said yes to what.

## The plan before code
**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The rule on an action (`guardMove`), with one kind more, `wordsAgreed`; yes, on every record type with actions, by the form or by the assistant. No page, button, change kind, engine or source is new. Tests on made-up types (Zibbet, Quillon).

**What exists and carries it**
- *The words with a digest:* a signature slot holds `consent` (ID, revision, language, title, text), refused if it is not plain text in one normal form, and `consentDigest` gives its one digest. The new kind holds the same `consent`, the same schemas and calls the same function.
- *Who and when, unchangeable:* the record's own change document, which every action writes in its own transaction and nothing can change or delete (0006). A person's yes to never billing the rest is kept there today (`BILLED_REST_KEPT`). The yes to words is an entry there with the whole words and the digest. **So no table, no function, no right.** The table of the signature papers (`signature_outcomes`) wants a contact, a passkey and a paper: it cannot carry staff.
- *Shown before the yes:* the question page before a confirmation (`restQuestion`), and the reviewed input that a confirmation is bound to.
- *Read afterwards:* the record's history, a block already ("Changes").

**New:** the kind in the language of conditions, its form and its words for the approver and the assistant; the page with the box; the fact "these words are agreed on this record"; the closed word `kind=wordsAgreed`, in the program and in the database, alone and inside a set (one migration).

**Files:** new `consent-schema.ts` (moved out of `schemas.ts`), `words-agreed.ts` (model and provider), `words-agreed-draft.ts`, `words-agreed-page.ts`; one line or branch each in the shared lists of kinds.

**Not built:** outsiders (C6, C8), "What this step still needs" (A2), a signature, several languages of one text, taking a rule off an action (no rule can be taken off today).
