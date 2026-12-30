# NEW-BESIDE-1 — design: "+ New ..." beside any link in any form

Status: DESIGN (read: REVISE, five musts; all of them and the rulings are taken in below and built)
Branch `packet/NEW-BESIDE-1`, cut from `packet/BUILT-IN-OUT-1` ba8a3d215. Names and figures are invented.

**RULE ZERO.** Which blocks make this: the link control of every form, and the linked type's own form. Can a company set it up without us: yes, in Customize or by the assistant, for any type whose records people add on a page of their own.

## What is there, and why it is not enough
The old order editor has a pop-up of its own (`reference.create`), written by hand into the design of that editor, with steps of its own. No company can write one, and it knows neither the rules, the starting values nor the questions of the type's page. It is not widened: **the small form is the type's own form, with fewer fields.** It posts where that form posts, so rules, numbering, required fields, starting values, questions before a yes and the key against a double press are the same code, not a copy.

## 1. In Customize (`declareNewBeside`, a new kind)
"Add from other forms", one entry for a linked type: `entity`; `where` (everywhere, chosen links, nowhere); `asks`, the fields asked beside the required ones; `at`, the links where it is offered (left out: at every link that leads to the type, also one that is made later). By hand and by the assistant's draft, the same change. It is a statement about a type, read by all forms; no form is changed by it.

**Default: off, also for a type a company adds itself. Advice to the owner: keep it so.** Rule Zero says that a company's screens change only when it adds something, and a list that must stay short (units, places) gets doubles when everybody can add from everywhere. It is one press per type, and one tick where a link is added ("People who may add such a record can do so right beside it, at every link to that record type"). The ready-made set does not switch it on.

## 2. Who sees it
Asked for each type once per page: may this person create it in the company of this form, and read it (else they could not choose what they made). Who may not reads the page as it is today. The small form and its Save ask again, by the ordinary path. The company is the one in the address of the form; a form that asks for the company itself shows no "+ New". A role's tick ("may add, for its own company") has its own form and does not count here.

## 3. What a person sees
- Beside a link that is a list: a button "+ New kettle". In the line editor: the last row of the list under the search box, as before.
- It opens the small form over the page, in a frame of our own site: a whole page of its own, without menu. The first form is never sent and never drawn again, so nothing typed in it can go: not by a refusal, Cancel, Escape or a second window. The way out does not hang on the frame: Close stands outside it, and a frame that cannot be opened (signed out, no network) is said in words. Closing while a Save is under way waits for its answer; an answer that never comes is told as "it may have been saved". Escape warns once when something was typed. At 390 px it fills the screen.
- What was typed in the search box stands in the name.
- One sentence: "It is saved as a record of its own when you press Save, also if you leave the other form without saving."
- After Save the new record is chosen in the link, and what follows from the link follows: in the line editor through the same path as a scanned record (`take`, which reads it again and refuses one the link may not hold), elsewhere when the form is reviewed or saved, as today.
- A link that takes only marked records (a customer, say) says so in the small form, and its Save adds the mark too, under the right for that mark; who lacks it is not offered the button there. A record that exists and lacks the mark is not chosen, in words.
- A rule that needs a field the company did not tick: the refusal is drawn in the small form with that field added and all that was typed; "open the whole form" stands beside it.
- Without a script the button sends the first form to the server, which draws the small form as a page and carries the first form along. Save and Cancel both come back to the first form, as it was.

## 4. Something like it is there already
The check that exists (`sameName`) is always asked by the small form, before the first Save goes through. What it finds is offered first, with "Use this one"; Save again makes the new one.

## 5. Approval
A company's approval stands on an action of the type, never on making the record. The new record is made in its first stage. The link then says "“X” is added and chosen. It is “Draft” and still waits for the approval of “Approve”." A rule of the first record that asks for an approved one refuses at its own action, with its own words, as today.

## 6. Refusals, in words
- Turned off meanwhile, or the link is gone: "“Kettles” can no longer be added from this form. Nothing was saved."
- No right any more: the words of the type's own page. Without a script both have "Back to your form", which holds what was typed.
- Saved, but this person may not read it: "It was saved, but you may not see it, so it was not chosen."
- The first form's link holds something else by then (another window): the link takes what was chosen last, as when choosing by hand.
- In Customize: a type nobody can add on a page of its own; a field its form does not have; a link that leads elsewhere; a change that changes nothing.

## 7. Two at once, once only, undo
One opening of the small form is one record: key and record ID come from the opening, not from what is sent. Pressed twice, sent twice or sent again after Back with something else in it: one record; the second time the page says that it was saved already and offers it. Two people who add the same name at once: the second is told by the check if the first is saved; there is no lock, as on the type's own page. Undo: the new record is an ordinary one and is archived on its own page.

## 8. When the design changes
A field or link that is retired drops out of the small form; a type that is retired is offered nowhere. A field that becomes required is asked by itself. Turning it off or rolling back changes no record.

## 9. Stored, grants, cost
- Stored: one key `newBeside` in the design, carried in the surface manifest behind a reader rung. A design without it keeps its bytes. **No migration, table or grant.**
- One header changes: a page asked for as a small form may stand in a frame of our own site (`frame-ancestors 'self'`); every other page stays `'none'`.
- On the list "waits for a review of its own" (`STAFF_KINDS_AFTER_OWN_REVIEW`): closed in the real sign-in.
- Cost: for each page with a form two questions about rights (add, read) for each type that is switched on, and one more for each link that takes only marked records; no records are read. 10,000 records: the same.

## 10. Left out
- "+ New" inside a small form: one form over another is the most a person can follow.
- Ticked rows of a List: that form does not say yet which type a question links to.
- Search words where the name is private: they are not put into it.
- A type with lines: the small form makes the record; its lines are added on its own page.
- Links that are changed on a saved record by a button of their own page take part where that button asks for a record.
- Files are added on the record's page after it is saved, as in every new form.
- A plain list of a link still holds only as many records as it does today.
