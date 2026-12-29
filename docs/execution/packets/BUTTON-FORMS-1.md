# BUTTON-FORMS-1 — the form of a button: one ask under the other, and a link that opens it filled in

Status: BUILDING
CI tier: pull request
Branch `packet/BUTTON-FORMS-1` from `packet/BATCH-286` 20055a1c5b. No migration, no function, right, role or package. The real sign-in is not opened wider.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The button block and the block "over the ticked rows", both widened for all their buttons. Yes: a company adds a button in Customize, on any record type, and it has this form and can be linked to. Nothing here names a button, an ask, a record type or a page; the proof is a made-up type and button (`test/helpers/button-forms-world.ts`).

## 1. The form
One place draws an ask for every button: `apps/web/src/ask-fields.ts`, in the marks and styles of a record's own form (`form-fields`, `form-field`). The label is above its box and names it; one ask under the other; the explanation, the refusal and "From the link" stand under the box; a number, day or yes/no is short, a choice or name middle, a long text wide. A group of lines stays a table on a desk, as the lines of a record do, and is one box under the other on a phone. It is used by the form of a button (`step-button.ts`) and by the ticked rows (`tick-actions.ts`), whose choice buttons were drawn over their words. The tables of the review ran together as well: cured by style alone.
- **A refusal beside its box:** what is missing or no number, day or choice: always. A refusal of an engine: where the engine says which ask it is about (`problemAt`; merging, filling lines, a changed break do). The others stand above the form, as before.
- **An explanation under its box:** where the engine says which (`hints` takes `{ ask, says }`); nine explanations of eight engines do.
- A Task (the other kind of button) already had labels above its boxes and is not changed.

## 2. The link
`packages/canonical-model/src/button-link.ts` is the one place: `buttonLink` makes the address, `readButtonLink` reads it; a scan's own address (`start`) moved there too.

**How to use it.** `buttonLink({ page, button, row?, ticked?, hiddenFieldIds }, values)` gives `{ href }`, or `{ refused }` with the reason in words. `page`: the address of the page the button stands on. `button`: its revision in the release. `values`: by the ask's ID (`to`, `lines.0.item`), over ticked rows by the field, or `<record>.<field>` for one row. `hiddenFieldIds`: what is kept from the person (`withheldFieldIds` of the record), `[]` where nothing is; it must be given.
- It only fills. The address holds no step, yes, key or proof, and the gateway's `fill` can answer with the form, a refusal or "asks nothing", never with a review.
- Each value is checked as if typed; a name must be one the form offers this very person. Else it is left empty with one sentence, the same for a hidden record and for one that does not exist. A name the form does not ask is said without repeating it.
- Without the right: exactly the answer of a press.
- Never in an address: an ask marked `private`, a type of ask that `MAY_STAND` says no to (a new type has to be put there by hand, or the types do not compile), a field in `hiddenFieldIds`. Fields marked confidential do not compile in this program at all.
- At most 4,000 signs; longer is refused, and one that comes in longer fills nothing and says so.
- **A tightening:** an address with `start` went to the review for any button. Now it does so only for a button that the company put on a scan, with the one answer that scan gives; any other opens the form.
- **The assistant has no new tool.** Whoever gives it one calls `buttonLink`.

## Limits
- **A Task cannot be linked to filled in**: `buttonLink` says so. Opening a Task may put away an earlier refused one of the same person, so opening it is a change, and a link may change nothing.
- Over ticked rows: a list of records. For a list whose rows come from an engine the address does not hold the row's turn; not proven. The engine's own question there (one of several) is not filled in by a link.
- No kind of ask is a file, or several choices in one box; the style holds for such a box, no button has one. Several choices are a group of lines.
- `general-blocks.test.ts` sees addresses read in the apps alone. `START` left its list, as it is now read in `packages/`; `fill` is not on it for the same reason. For the orchestrator: that gate could look there too.

## For the join
- **AI-BASE-1**: its button "Update the choices below" (`ask.decides`) goes into the `under` of `drawnAsk` in `step-button.ts`, not after the field; `optional` on a group needs nothing of the layout, but `problemOf` now gives `{ at, says }`. Its question (a): `buttonLink` is the way.
- **MAIL-1**: its type `secret` has to be `false` in `MAY_STAND` and `short`/`middle` in `widthOf`; both stop the type check until it is there.
- **SCAN-1** is in the base: its field and script are unchanged, its files run below.
- Shard 854 is provisional.
