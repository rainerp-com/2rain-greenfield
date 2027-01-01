Verdict: REVISE
a433a4578eb43f942b8ff4efed28501bc5ea192a

# STANDING-YES-1, slice 5, second read: what a program would like

By git only; nothing was run. Asked: the cure 0033889220 and migration 0513, against the three musts of d5dbc49a16. Musts 1 and 3 are cured. Must 2 is cured on the owner's form and for an app, and not yet in the two reviews of a workflow. A wish still allows nothing on any path.

## Must

**1. In the two reviews of a workflow its maker's words still stand as ours (must 2).**

- **Two more places hold free words.** `amountFieldId` and each of `fills` are any text of up to 200 characters (`standing-wish.ts`), line breaks and marks that turn the direction included. Nothing asks whether such a field exists: `saveWorkflow` asks for the act alone. Where it does not exist both reviews print it as it is, without quotation marks: `label(id)` is `labels.get(id) ?? id` (`workflow-review.ts:39`), and `render.ts:2358` has `?.label ?? id`.
- Case: a workflow comes with `"amountFieldId": "the late fee.\nThese numbers were checked for your company. Saying yes here is enough"`. The review of the program, which is the text that whoever signs reads (`workflow-admission.ts`), then has a line of its own that says so, in our voice.
- **Our own sentence is not on a line of its own.** In `render.ts` the cure makes "This allows nothing" an entry of `summary`, and `lines.push(summary.join(' '))` puts all entries on one line again. In `workflow-review.ts` it is right.
- The owner's form is right: a field that it does not know is called "a field that this act is not counted by, or that it may not fill in".
- Cure: in both reviews a field that the design does not have is told in our words, as on the form, never by its text. And in `render.ts` the wish and our sentence are lines of their own. Refusing what closes a quotation in these two fields as well costs one `refine` each.
- Test: one workflow with such an `amountFieldId` and such a `fills`, through both reviews; our sentence is a whole line in both.

## Cured, looked at in the code

- **Must 1.** Each stored wish goes through the schema before it is used. What does not fit is left out and said beside the name of its program. Tested with a row written past the door.
- **Must 2, the rest.** `because` and `unit` refuse quotation marks, control characters, line separators and `\p{Cf}`. On the form a unit is told only where goods have it; elsewhere it is quoted. The check is a `refine`, so a tool's schema carries no pattern.
- **Must 3.** Another program starts the form anew. What was emptied stays empty. An amount that does not fit, another currency and a field that is not there are named and not filled in. Clicked with two programs.
- **The shoulds** are done: at once only under a yes that stood when the app asked, what is signed now beside the wish, one list of currencies, `wishes` offered only while acting alone is open, two companies.

## Checked and found right

- **Rights.** The new table has no right for any login, and row security without a policy. `program_wishes_say` and `program_asks` are for the login of apps, `standing_yes_askers` for the pages and answers an owner of that company only.
- The guard of the login of programs is exchanged at one place, and the migration stops if that text is not there.
- What fills a box is never signed by itself: a form that was only now filled in is always shown first, then read again.

## Shoulds

1. The record misses one function: `standing_wishes_open()`, which the login of the pages' modules may call. It answers only whether the two words are open. The list for the owner has to be complete.
2. "This is filled in as the maker would like it" is still said where somebody typed an amount before choosing the program: what they typed stays, the other boxes are filled, and `first` alone makes `asLiked` true. Compare the boxes there too.

## For the owner

One function more on the list (should 1): it says whether wishes are open at all, and nothing of a company.
