Verdict: ACCEPT
447ddddcf2759aedfea09a63c73a09d0fb608d56

Read by READ-COUNT-BUTTON-2, 31 December 2026, by git only. Nothing was run; what follows is read in the code of this commit. Where the record says RUN, that is its writer's word.
In short: the must is cured at its root, no button that works is hidden, and I found no page that still offers the dead one.

## Musts
None.

## M-1 of the first read: cured
- `booking-slot-kind.ts`, `apply/editor.ts`, `surface-contract.ts` and `upgrade-replay.ts` are the same as on main 19cfb859f3. So the five Tasks and their numbers are written as before, and the digest that an own button keeps does not move: part (a).
- What binds a stored button (`popupOptions`, used by the replay and the normaliser) still knows "Change how many"; only `allPopupOptions`, which Customize and the assistant's drafts read, leaves it out. An own button on it, and its later revisions, stop no upgrade: part (b).
- The first unit test holds all five Tasks and an unbroken row of numbers. The replay test alone would not see a renumbering, because it writes and replays its chain with the same code; the two together do.

## Does it hide something that works? No
- The list names an operation only if it is "change how many", follows a role by name (`followsRole`) and its owner is no line (`isLineType`). The refusal asks the same two functions.
- The refusal itself lets an answer of 1 through. That helps nobody: asking for more than one is refused there from the first day of asking by kind, so the booking always stands at 1, and 1 again is `booking.invalidQuantity` in 0352.
- A type that becomes a line later gets the button back by itself: the list is worked out anew for each release.
- Lines, "Choose", "Cancel", "Confirm", "Change dates", and the classes without a pick by name are not touched.
- The list travels with the definition: through the cache, the copy made for former values, and into the view. An old release needs no upgrade, because its stored design is read.

## Does one place still offer it? None that a person sees
Followed from every caller: the page, its next step and menu and the opening of its Task (`offeredActionIds`); own buttons drawn, opened, sent again, filled from a file, started by a scan or a link (`availablePopups`); rows of a list, of a line table, and the two forms (`loadRowButtons`); the assistant's "available actions" of a record (`availablePopups`). Bare under "More" stays away because the Task in the design owns the operation.
In Customize a new own button cannot be made; one that is there shows why it is idle and can only be taken off.
The loader that verifies a candidate release does not carry the list. It draws no page, so nothing follows from it.

## Shoulds
- S-1. The assistant's map of the business (`packages/operations-agent/src/business-map.ts`) still lists the Task "Change how many ... by kind" for such a record, so the assistant may propose it and meet the refusal. The order leaves that door as it is, and it did so before. One line there, asking `view.neverAnswered`, would spare the person a useless proposal. The record's list of places does not name it.
- S-2. The comment on `allPopupOptions` is right that `popupOptions` must go on knowing the Task. Whoever joins should not "tidy" the two into one: that brings M-1 back.

## Rule zero, rights, companies
No type, trade or role is known by name. No migration, right, login, table, money or stock. The list comes from the company's own release and is kept under that release's key. The refusal gives the same word as before to page, workflow, assistant and API.

## At the join
Tried with `git merge-tree` against BATCH-296 c110f6b0bc, BATCH-301 5168ef81f and BATCH-303 d341e8fce: only `ci.yml`, `package.json` and `reachability-producers.ts` conflict. Take the batch's side, then `regen-shared.mjs`. The two reds and the one file not run that the record names in `test/architecture` still have to be seen green on GitHub.

## For the owner
Nothing to decide.
