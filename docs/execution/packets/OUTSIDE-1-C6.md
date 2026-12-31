# OUTSIDE-1-C6 — "Ask outside": what people nobody knows may fill in, and what an owner signs of it

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-C6` from `packet/BATCH-302` at 770d3a6c91 (A2, A4 and batch 296 in it). Design: `OUTSIDE-1-SITE.md` on packet/OUTSIDE-1-SITE, sections 8, 9, 13, 15, 16 (row C6) and 17. Critical: outside access, permissions, money, a migration.

## FOR THE OWNER, checked against the picture of the database
- **New logins, tables, functions, rights, settings and clocks: none.** Two functions of the door say something more (migration 0464): `outside_sorted` (what goes out by a door) knows a form, and `outside_decision_terms` (what you read before your passkey) tells each form whole.
- **What it does:** a company makes a form for its site: which record it makes, what is filled in, what is chosen from what it shows, what must be there, which action's questions are asked too, how long it is meant to be kept, and the words around it. Staff look at it as a preview.
- **Nothing can be sent.** No function takes what a form asks, the button is off, and the preview has no address to send to.
- **What stays closed:** the whole change "Ask outside" in the real sign-in, as "Show outside" and "Outside page" are (`STAFF_KINDS_AFTER_OWN_REVIEW`), in the worker and in the database. It waits for a review of its own.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** One new block, "Ask outside", which the design and its reads allow: a staff form is of a member with rights, and widening it would let one stand before strangers. It works on every type a company keeps by itself, with and without stages, with and without lines (tested: all four). It names no type, page or trade; the tests make up Zibbet, Quillon, Plonk, Trelk and Gadget. Three kinds of part join the one list of parts of a page: `form`, `dates`, `basket`.

## After the read (ACCEPT at ca7cff7ee2, no musts; review claude/review-OUTSIDE-1-C6-code-1): its seven shoulds
1. What is asked and what the step's reader says are matched by the key both have, no more by kind and field: words nobody agreed to, a second rule about one field, and a thing the reader cannot tell or says nothing of are not taken for met. On a real record in `outside-form-preview.test.ts`. Nothing may be sent while anything is missing or unsure (C8).
2. What a "when" goes by is signed with how it is made. 3. A rule's own "when" and "asked only when" both count, against costs and in the words. 4. A place for files asks the owner's right to upload and to attach there.
5. A stranger may answer what decides whether they are asked, where the named action alone goes by it: wider than the words of S8-2, needed for "a company? then its number"; the owner reads "They say themselves whether something is asked of them, by ...".
6. The yes that puts a record on a page is followed like any gate, and a yes the design fills in by itself is refused. 7. The test of the shipped types compares the list.

## How it works
- **`outsideForms`,** one optional key of a design (`outside-form-schema.ts`); `outside-form.ts` holds all rules, asked by Customize, the compiler, the preview and the door alike.
- **A stranger never answers what a person has to answer.** No field or link that `gateIds` finds stands on a form; approvals (by an amount, by lines, in order) count as gates here, and so does the yes that puts a record on a page for everyone. The one exception is what the named action itself asks and a stranger can say or bring; a certain answer never, and not what anything else looks at as well.
- **No amount,** no number with decimals, nothing that says what an amount is in, how it is taxed or where it is booked, nothing the application writes.
- **The action a form names is only a list of what is asked.** What a stranger can bring stands on the form by itself, also when the action asks more later; of all else they read one sentence, "The company looks at this.", told by the design alone, so it is the same whether that is met or not. Staff read in the preview what it stands for.
- **"Asked only when ..."** by something that tells a cost is refused where a stranger would see the question come and go. What else it goes by and is not shown outside, the owner reads by name.
- **Signed whole:** the form, its words, the first stage, the action with every need and its "when", what each field is made of, and which of its fields anything looks at. One thing differs and the form waits; the pages stay.
- **An owner opens only what they may do:** making such a record and such a line are among the rights the door rests on.
- **The price that was said** has a place of its own, with its moment, that nobody types and nothing goes by.

## Decisions, one line each
- `packages/canonical-model/src/app-alone.ts` is taken byte for byte from packet/BATCH-298 (DOOR-1 and DOOR-2), for `gateIds` with S1-1 cured stands there alone. Nothing else of that file is used.
- The design says that a change that makes a field a gate closes the form. Here such a change is refused in words ("take it off the form first"), as for a view; the signed digest holds it as well, for a design that comes another way.
- A form stands on pages for everyone alone: who is signed in as a customer comes with slice 7.
- "Asked only when" by a cost is refused only for what a stranger brings: what the company answers is one sentence, always there.
- The first call of the assistant keeps under its limit by a shorter first sentence of `declareCostPlan`.

## Proof
- **Unit, `outside-form.test.ts` (19):** each kind of gate on made-up types, both ways round; the exception; amounts; costs; what was said; what is signed; met or not; every kind of box; the form in Customize against the assistant.
- **PostgreSQL:** `outside-form.test.ts` (4: read whole and opened by one yes; a form that differs waits and the pages stay; the owner's right taken away; no page, no form) and `outside-form-preview.test.ts` (an installed application over HTTP; the page of a real record before and after a need of the company is met, by the action's own reader).
- **Controls, 18, each run red for its own reason and restored:** `c6-form-unsigned`, `c6-step-unsigned`, `c6-gate`, `c6-approval-is-a-gate`, `c6-shows-itself`, `c6-also-another`, `c6-certain-answer`, `c6-amount`, `c6-approval-by-what-was-said`, `c6-when-over-a-cost`, `c6-met-or-not`, `c6-without-a-page`, `c6-right`, `c6-second-rule`, `c6-silence`, `c6-when-is-signed`, `c6-files`, `c6-yes-by-itself`; after the cures the five new ones and those on changed lines ran, not the rest. They hold each control of the row.
- **Green in the sandbox (Node 22.24.0, PostgreSQL 16):** the three type projects, eslint, prettier, `regen-shared --check`, all control texts, the picture of the database made anew; ten PostgreSQL files (137 tests: the door, its clicks, lines, pictures, whole, preview, migrations, the decisions, and these two) and `standing-authority`; 30 unit files that name something changed, among them `design-writes`, `closed-parts-kept`, `staff-review-kinds`, `customization-upgrade`; the agent's cases; `test/compiler` and `test/contracts`; 16 architecture files.
- **Red here and not by this:** four tests of `dependency-boundaries` and one of `repository-hygiene` want a real Docker (the rest of `dependency-boundaries` was stopped, for it waited for that); one of `determinism` wants the pinned Node.
- **Not run:** the other unit and architecture files, integration, the language coverage to its end (its decisions are written; it wants a whole run), the form in Customize by clicking in a browser. The preview was looked at in Chromium, wide and as a phone.

## Limits
- What a form means to a company's own code (a workflow, a calculation) is not known: `gateIds` reads the design. C8 asks its approver before anything starts by a request.
- A link of the record itself cannot be chosen on a form, only the one of a line; an action that wants such a link is the company's.
- A field is called what its label says; there is no second name for outsiders.
- The days are what the company says; nothing is erased before piece E, and so no real form opens before it.
- How many of a thing may be asked at most is a setting of C7.

## For the joiner
- Migration 0464 (0452 until BATCH-303), reader 414 and suite 923 are provisional. The migration changes both functions in place and stops by itself where the text is another one; its anchors stand in the last texts of `packet/OUTSIDE-1-C5` too.
- With 298: `app-alone.ts` is the same file; where 298 changed it later, take 298's.
- 298 states `outside_decision_terms` whole in its 0448: this migration has to come after it. A part of a form goes out also while its form waits, as `records` does: whoever draws a site asks for the form (C7).
- With C1 to C5: `outside_page_now` tells the site no kind of part it does not name, so a form stays away from a site by itself until C7 and C8 name it (read there, not run). "One basket": the part `basket` and the page `/b/` become one then.
- `whatPeopleCanSend` stands among the terms only where a form is signed, so every older text of the terms is as it was.

## Test it yourself
In Customize as the demo manager: "Ask outside the company", choose a record type of your own, choose fields and what must be there, approve, put it live. "See it" opens the preview. Then ask for one of these fields by a rule on another action: it is refused, and says to take it off the form first.
