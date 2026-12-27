# BUTTON-ACTS-1: any action of any engine behind a company's own button

Status: BUILDING
CI tier: pending full
Branch `packet/BUTTON-ACTS-1` from `packet/BATCH-281` 8ff7509bbb. Critical: money read, rights, company separation. No PR, no full run.

**The test of RULE ZERO.** Blocks: the button block (`addPopupActionRevision`), the general form and the general review; a company makes, renames, copies and takes off the same buttons in Customize, on its own record types, without us. The three pages of today fail the test; they are deleted here.

## Exists, and is reused
- The button of a record page: `popup-actions.ts` (`PopupRevisionSchema`, `popupOptions`, `compiledPopups`), drafted by `popup-revision.ts`, the form in `customize-screen.ts` (`popupEditor`), the assistant (`PopupCommandSchema`), admitted by `popup-admission.ts`, pressed as `compositionAction` on the page's own address.
- The catalogue `step-catalog.ts`: what a step of an action may do.
- The engines, untouched in what they decide: `line-cost-move.ts`, `time_apply` through its operation, `give-numbers.ts` (all of the provider package).

## The contract (`contract(ENGINE-ACTIONS)`, for the other lanes)
1. `step-catalog.ts` gains `ENGINE_ACTIONS`. An entry says: `on` (`record`, `line`, `timeEntry`, `list`); `asks` (id, words, type `choice`, `minute` or `text`, required, starting value from the thing or none); `offered(definition)`: the record types it is there for and the operations whose right it takes; `reads`: what stands on the review; `refusals`: every reason with its sentence; `again`: what a second press does; `undo`: in words; `step`: whether another action may run it, or in words why not.
2. A button is the member that exists: `target.kind: "engineAction"` with the entry's kind and the operation whose right it takes. New beside it: an ask may carry the company's own words, and the order of the asks is the order on the form. New reader (surface).
3. `EngineActionGateway` (provider): `offered`, `read` and `run`, by the button's ID in the live release. It checks the right first, reads through the entry's engine, makes ONE digest of everything read, and compares it at the press before the engine runs; the engine compares again under its own locks where it holds some. It knows no engine: `serving-gateways.ts` hands it a list.
4. Web: one form and one review (`engine-action.ts`) for every entry: what it is now, what it becomes, what follows, one yes. Heading and buttons are the company's own words. The button posts to the page it stands on: no new address.

## The doors that change
| Today | After |
|---|---|
| `?moveLine=` and `renderLineMove`, `lineMoveBody` | entry `moveLine`, on a line; the button stands beside each line and on the line's page |
| `?correctTime=` and `timeCorrectionPage` | entries `correctTime` and `removeTime`, on a time entry |
| `?numbers=` and `renderGiveNumbers`, `giveNumbersBody`, the note on the list | entry `giveNumbers`, on a list, with how many there are |

The change that turns an engine on (planned cost by line, Correct time, Number by itself) also writes the button into the design, as the same member Customize writes. It is written once: changed or taken off by the company, it stays so.

## Rights and separation
No right is new and a button gives none: the entry's operation is asked at `offered`, `read` and `run`, in the thing's own company. Correct time stays for people named for it. A button of a type the engine is no longer on is idle: nothing is drawn, nothing runs.
Closed in the real sign-in until a review of its own: `addPopupActionRevision` with `engineAction` (one row in `staff_member_closed_part`, provisional migration 0378).

## Slices
1. Catalogue, member, reader, admission, closed part, Customize form and the assistant. 2. The gateway, the form and the review. 3. Move a line; its page deleted. 4. Correct time and Remove time; page deleted. 5. Give numbers; page deleted. 6. The test over the whole catalogue; the clicked proof on a company's own types. 7. The list of the other private doors.

## Questions for the design read (none stops the work)
- **Q1.** The person who drafts a button need not hold its right: an owner cannot hold "Correct time" and could otherwise never rename or take off its button. The right is asked at the press.
- **Q2.** Give numbers: the digest covers the release and how many records wait, not the first number: other people's new records move that all day. The page says so, as before.
- **Q3.** None of the three runs as a step of another action: each needs a choice or a yes of its own, or works in many transactions. The entry says why in words.
