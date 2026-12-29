Verdict: REVISE
cf69aaeac23eb62b975166d81d181459a0311ffb

Read with git only; nothing was run. The two later commits were looked at where the design leaves a question open.
The base is right: one statement about a type, read by all forms, and the small form is the type's own form with fewer fields. No page, type or field is named, so rule zero is met. Building goes on. Put the rulings into the design text and the code; no second design read is needed, the code read checks them.

**Musts (each can lose what was typed, or make a record nobody meant)**
1. **A way out that does not depend on the frame (§3).** Cancel stands only inside the framed page. After a lapsed sign-in, an error, or a page that may not be framed, the frame is empty or has no Cancel. A phone has no Escape and the frame fills its screen: reloading is the only way out, and the first form is lost. Cure: a "Close" button of our own outside the frame, always there; if the frame shows no small form, say "This could not be opened. What you typed is still here."
2. **Closing while Save is under way (§3, §7).** Escape or Cancel after Save, before the answer, removes the frame; the record is still made, is not chosen, and nobody is told. Cure: once Save is sent, closing waits for the answer; if none comes, say "It may have been saved. Look for it before you add it again."
3. **"One key for the life of the small form" is not true yet (§7).** The key and the new record's id are made anew at each drawing, so Back and Save again is a second save. For a name the check of §4 stops it; for a type without a name nothing does. Cure, one way and not two: the opening mark of BUTTON-FORMS-1. One press on "+ New" is one opening; key and record id follow from its mark and the person, through refusal, Back and reload. Sent again after it was saved: "“X” was saved already", with "Use this one". This branch does not hold that work yet: join it first, make no second mark.
4. **Without a script the carried first form can vanish (§3).**
   a. A page's form may be 256 KB; a larger one arrives empty, without a word. Carried inside a hidden field it grows a good deal, so a long slip that fits by itself no longer does. Cure: measure before the small form is drawn, as it will be sent; too large: draw the first form again with "This form is too long to add a record from here. Save it first."
   b. A small form offers "+ New" itself. Without a script the outer first form is then dropped when the inner one comes back. Cure for the first version: a small form offers no "+ New", with a script or without.
   c. All of it comes back: "leave empty" ticks, the company chosen in the form (it is dropped now), the version of an edited record, stage, search words, and the marks of BUTTON-FORMS-1 (what the link filled, the opening, its key).
   d. What comes back is only drawn. No yes, reading mark or key press of the first form counts as given; a form that does not know the return refuses it and does nothing.
   e. An answer marked private or secret is not carried: say that it has to be typed again.
5. **A field left out that a rule needs (§1, §8).** The code already asks a field that a refusal names; the design does not say so. Write: a refusal that names a field or link not asked brings it into the small form, with its words and everything typed. A refusal that names none, or needs what only the type's own page has (lines, files), offers that page in a new window. Starting values of fields not asked still count, as on the own page.

**Rulings on the other questions**
6. **Where it stands.** The one drawing of a question offers it, not each page: plain form, line editor, a button's form on a record and over ticked rows, a scan's form, a form opened by a link with values. All use the drawing of BUTTON-FORMS-1 after joining. Any of these that waits is named in §10.
7. **Company.** The company is the one that stands in the first form at the press, not at the drawing. A form that asks for the company itself and has none yet says "Choose the company first" in place of the button. Changed afterwards: the choice is checked again at review or save and refused beside its box.
8. **May this link hold it.** The line editor asks the server; a plain list only adds a choice. Before either says "chosen", the server answers by the same rule. Not allowed: "“X” was added, but it cannot be chosen here", with the reason if this person may know it. The same for "Use this one".
9. **What the check may tell.** As it is: it names only records this person can open, by a name or number shown to them. Keep that, and say it in §4. Of a hidden one nothing is said, not even that there is one. A rule for unique numbers answers in the words of the type's own page and names no record.
10. **Who sees it.** Agreed, and asked again at the form and at Save. If the right cannot be read, no button.
11. **Waiting for a yes.** Agreed. If making the record itself asks a question or a yes, it is asked inside the small form and the address stays a small form; Cancel there makes nothing.
12. **Default.** Agreed: off, also for types a company adds. Customize offers the press when a link to a type is made, and a ready-made set-up may switch it on as its own choice.
13. **The old pop-up of the order editor.** Where a type has the new entry, the new form stands; never both at one box, and the old one gets nothing new.

**Too much for a first version?** Nothing has to go; chosen links and the way without a script are both ordered. "+ New" inside "+ New" is left out (4b).

**Tests that prove it, on made-up types:** a phone with a lapsed sign-in in the frame; Cancel during a slow Save; Back and Save on a type without a name makes one; without a script a slip just over the limit, and one with a "leave empty" tick and a chosen company; a rule that needs a field left out; a same name this person may not see; a record the link may not hold, in a plain list.

**Small.** Take the button's words from the type's name, not from its page's name with "form" cut off. Search words that go into a private name field do not go through the address. Say in the frame when Escape would throw away typed words.
