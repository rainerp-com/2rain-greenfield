Verdict: REVISE
c33b21755dae454f66afa2da144a4c366e7ce8e6

Read only; no test was run by this reader. Two musts, both about a link over TICKED ROWS and both a few lines. The link to a button on a record, the form itself and the tightening of `start` hold.

## Musts

1. **After the yes, "Back to the list" opens the same form again, filled in, and says "nothing is done yet".**
   Where: `apps/web/src/tick-actions.ts`, the three `<form method="post">` have no `action`, so they post to the address the browser stands on, which still holds `fill`, `fillTicked` and the values. `submitTicked` in `apps/web/src/surface-runtime.ts` then makes `here` from that whole address, and every "Back to ..." link uses it: on Done, on Done before, on "Nothing was done", on the review.
   Harm: a person who has just done the act and presses Back sees the same rows and values, with a sentence that nothing is done yet. A second round gets a new key, so the guard against a double press does not hold it back; whatever may be done twice on a row is done twice. After a refusal ("go back and tick without it") the list cannot be reached by that link either. The button on a record does not have this: its form posts to the page's own address, and a test proves it.
   Cure: in `submitTicked` take the page without the button (`readButtonLink(url)?.page`) before `here` and the company bar are made, or give the three forms that address as their `action`. Test: open by a link over ticked rows, say yes, press Back: the plain list stands there, without `fill` in its address.

2. **The page does not say that the ROWS came from the link, and may say the opposite.**
   Where: `tickPages` gives `fromLinkSaid` the boxes only. A link that ticks rows and fills no box reads: "A link opened this form, and nothing in it was filled in from the link." With a value filled in, only that value is marked.
   Harm: over ticked rows the rows ARE the choice: which bills are paid, which records are changed. A link prepared by somebody else with one row more is exactly what the sentence has to make a person notice, and here it calms them.
   Cure: say it in the same notice, for every link over ticked rows, for example "The link also ticked these 3 rows. Check that they are the ones you mean." and never the sentence "nothing in it was filled in" there. Test: a link with rows and no value.

## Small points (no new round for these alone)

- **`buttonLink` over ticked rows does not ask `mayStandInLink`.** For an engine's own question (`ask.<id>`) it looks at `hiddenFieldIds` alone, so an ask marked `private`, or a type that `MAY_STAND` says no to, WOULD be put in the address. The reader leaves it empty, but then it already stands in the address. No ask of today is private, so nothing leaks now; the record's sentence "Never in an address" is not true for this place. Here the forgotten side is the unsafe one. Cure it before a type `secret` joins, with a case in the control's test.
- The notice and the marks "From the link" are gone after Search, More lines, a refusal or Edit, and the review does not have them. The first page always has them and the review reads the values out, so this is no must; keeping the names of the filled boxes as hidden fields would keep the marks.
- `typeable` stops control signs and the signs that turn the direction of text, but not signs that show nothing (zero width space and joiners, the left-to-right and right-to-left marks, the byte order mark). "Nothing that no person could type" is wider than what it does.
- An address with `start`, for a button on a scan and with its one answer, still opens the review at once and does not say that the answer came from an address. That is what a scan needs, and it takes a yes; the record should name it as a limit.
- `reading` gives the engine's `problemAt` also with the sentence about a name that the company fixed and that is not offered. Two engines always send `problemAt`; with today's asks no box gets the wrong sentence. Give it only where the sentence is the engine's.
- Over ticked rows "* Required" stands there also where nothing asked is required; the boxes in each row have no star.
- Nothing in the program calls `buttonLink` yet except tests. The record says so for the assistant; whoever calls it first has to give the true `hiddenFieldIds`, as `[]` is believed.

## What was looked at and holds

- **Only fills.** `fill` answers a form, a refusal or "asks nothing"; a review, a page or an onward step falls back to the plain form. Step, yes, key and proof in an address are not read. The form gets a new key. Tasks are not opened by `fill`.
- **Learns nothing.** The right is asked first and gives the answer of a press. Hidden, unknown and other-company records get one sentence; a name counts only if the form offers it to this person. Where an engine refuses, it does so as at a press. A name that is not asked is not repeated.
- **`start`.** Past the form only for a button that the company put on a scan, with no answer or the one that scan fills; everything else opens the form or the page.
- **Text.** Everything from the address is escaped; over 4,000 signs nothing is filled in; only our own page is taken.
- **The form.** Questions, defaults, hints (those of an ask that is not shown stand under the form), the key and the review are all still there. The yes is still compared with what was reviewed; the digest is unchanged. Lines hidden on a phone are empty ones and hold no box that must be filled.
- **Refusals beside a box.** Only where that box is shown; the sentence is the one that stood above before.
- **Pictures.** 390 px and desk: one ask under the other, label above its box, boxes 44 px high, tables of the review readable. Each box has a label; the order of the keys is the order on the page.
- **Rule zero.** No button, ask, type or page is named; proof on made-up types. The compiled release is not touched; recorded pages differ by the style sheet's address alone.
- **The two controls** break what they say. `link-secret` covers the button on a record only (first small point).
