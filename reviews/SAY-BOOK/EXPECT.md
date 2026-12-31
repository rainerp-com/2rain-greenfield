# READ-SAY-BOOK: what I expect, written and pushed before the check ran

I read the two files of statements and the engine (the newest text of each function, out of a database of this commit). The packet's record is not opened yet. The check has not run on anything of mine. `designs.ts` makes each design; they compile.

## Four designs, and one beside them

| Design | Right? | What the engine does, from its code | What the check ought to say | What I think it says |
| --- | --- | --- | --- | --- |
| R1 bikes hired by the hour, somebody at the counter does it all | right | every act goes, for the owner and the counter | nothing found | nothing found |
| R2 a rental with stages of its own and a tool that is booked, with the buttons Customize makes | right | goes | not known, in words a person understands | not known |
| W1 the bike and the hire each have their own list of sizes, and the two have to be the same | **wrong** | the engine compares the hidden names of the answers, and no answer of one list is one of the other: "Hold" is always refused, `booking.resourceIneligible` | a fault, or not known | **nothing found**: it is a "limit", held against no list |
| W2 a clock that starts only on the stand, and no action brings a repair there | **wrong** | "Clock in" is always refused, `timeClock.stageNotAllowed` | a fault | a fault |
| E1 a repair people clock on, and a party whose lines book tents; both end by an ordinary action | right | the end is refused while a clock runs (`MODULE_RECORD_STILL_HAS`) or a tent is booked (`MODULE_MOVE_BOOKINGS_OPEN`), `record-finish.ts` | it names that | **does not name it**: only an action that calls off, and stages that let go, are stated |

## Four acts, from the press to the last function, and what I find unstated by reading

| Act | Refusal of the engine | Stated? |
| --- | --- | --- |
| Hold (`booking_apply` 0397, the guards on `booking_commitments`, `booking_check_remaining`) | somebody else has it still, after their hours: `booking.capacityTaken`, for any later hours too | **no**; "nobody else may have it in those hours" has another code |
| the same | a charge by what was used, and the record had one already: `booking.possessionAlreadyRecorded` | no; charges are "not known" as a whole |
| Other dates (`changeInterval`) | the same `booking.capacityTaken` | **no** |
| Exchange (`swap`) | the other one is still out with somebody: `booking.capacityTaken`; at an earlier time: `booking.historicalOverlap` | **no** |
| Hand over (`start`, `booking_fulfil` 0356) | with a new end, and somebody has it then: `booking.newEndTaken`; at an earlier time when somebody else had it: `booking.historicalOverlap` | **no** |
| Clock out (`time_apply` 0398) | all that hang on the set-up | yes. It asks for the right to read the record, which the engine does not |
| The record that booked, or that people clock on, ends by an ordinary action (`finishRefusal`) | see E1 | **no** |
