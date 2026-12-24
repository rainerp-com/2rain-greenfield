Verdict: ACCEPT
77da84051474edbb15e8c840914b038f0ec52f16

Code review, round 2, by reading only: nothing was run. Read: the piece's own changes b1c2ec65a..77da84051 (with 2df4dad36), and the record in cd0025a5993e87c746eceb22ee71d3a37e641d88, which changes nothing else. Round 1 is on this branch's history and stands for the rest.

## The two blockers are closed
1. **A typed time is never dropped.** Time, note, "Use this time" and Confirm are one form. At Confirm `unreviewedTime` compares the field and the note with the time in the verified token; another time, an emptied one, a lone note or an unreadable time confirms nothing and shows the review again. Enter in the field presses "Use this time", the first button of the form. Tested through the page, in the browser, and by the control `du-typed-time-dropped`.
2. **The time can be given once the hours are over.** `ended` now carries the moment, the page asks for the time without offering a yes, and the sentence names both ways. The engine marks such a booking a no-show by itself; its own Hand over takes the real time from there, and so does this one. One that a person marked stays closed. Tested with the engine's mark never made, made before, and made while the page is read.

## Can rent still start at a time nobody read? No.
- **Page left open over the end of the hours, no time typed:** the review held revision n. After the end `withLapsedBooking` reads n+1, whether the sweep ran or not, so the press is stale and the page is shown again, asking for the time. Behind that the engine refuses a start outside the agreed hours. By hand: booked 08:00 to 17:00, read 16:55, pressed 17:30: nothing moves.
- **The same with 08:00 typed and read:** also stale once; the page keeps 08:00, and the next yes starts the hire at 08:00.
- **Page left open within the hours:** the hire starts at the press, which is what the page says ("at the moment this is confirmed").
- **A time in the wrong form:** there is only one form now.

## 0273, second body
It is 0139's body, its newest definition, plus the declared `lapsed` block and key; I compared them line by line. It has the same read right, writes nothing and grants nothing. Non-stock steps do not use `lapsed` for their outcome.

## Small points of round 1
- The due keys of all returns are taken sorted, before anything else, with the text `openFollowUp` hashes; there is a test with returns in opposite order and a control.
- The time field stays for a role with 0 late days. That is right: the engine takes an earlier time of the same day there. The page says how far back it goes and refuses more before the yes.
- 2df4dad36: what a press did is read from the step's own line on the booking, by the press's own request key, under the reader's right. Good.

## Controls
19 now. Every mutated text in a file this round changed, in all packets, is there exactly once at the head.

## Left, not blocking
- The record's Gates section says "Running; results follow" while its status line says the gates are green. Put the real results in before the join.
- On an action that itself needs an approval, a time typed before the approval must be typed again after it. The page then reads back the moment of the press, so nothing is silent.

## Join notes
As in round 1: 0273 and reader 197 are provisional, and the control files that name 0273 follow a renumbering. 0273 now also replaces `booking_linked_state`: if another piece in the batch restates it, join the bodies. New shards postgres-303 and 304.
