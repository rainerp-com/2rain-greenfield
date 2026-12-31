# CHECK-MACHINE-1: designs made by chance, pressed in the real program, held against the check

Status: BUILDING
CI tier: pull request
**For the owner.** A check says beforehand what in a company's set-up will not fit. This machine finds out where that check is wrong.
- **What it does.** It makes up small set-ups by chance, tries everything people can press in the real program, and compares that with what the check says.
- **How much.** 1,250 set-ups made, 1,090 pressed through (188,519 presses). In 936 the check says "nothing found" of something.
- **What it found.** Eleven ways in which "nothing found" is wrong, and two in which the check complains although people simply get on with it.
- **An example.** A booking's button also moves the car to "Taken". Somebody took that car by hand before. The booking can never be started any more, and the check said "nothing found". This came in 35 set-ups.
- **Can it be trusted?** It found by itself what three people had to think up before, without being shown their designs. What it cannot make is said below.
- Nothing in the product changes. You see none of this.

**RULE ZERO. Which blocks make this?** None is made. It puts together what Customize offers, by ordinary changes, and knows no trade, type or field: its types are called Falo, Rime and Tuka.
Branch `packet/CHECK-MACHINE-1` from a1e291cbad. The check is not touched, and nothing that was found is cured.

## How it works
- **Making** (`config-machine-make.ts`): one to three record types from a number, with stages, links, lines and one to five things they do or ask, mostly on one link and one action so that they meet: 18 kinds of parts, 11 kinds of waits, 8 of checks. Customize refused 358 parts and the compiler 144 worlds; 16 more could not go live (a box fixed once that a check at the save reads, as filed before; a button by an action into such a check).
- **Walking** (`config-machine-walk.ts`): from nothing, at the gateway, by everybody who may, with the least and with all, each other answer in its turn. It keeps a map: every state it came to, what led on, what was refused and how. A wait of a "yes" is asked and given.
- **Comparing** (`config-machine-judge.ts`): *never* done, *stuck* but for Archive, *not told*; and *false alarm*. Where something was left untried that could change it, it is "to look at".
- **Making small** (`config-machine-run.ts`): parts go while the find stays, refused in the same words. The same maps serve every form of the check, so another check is compared in two minutes.
- **What one world costs:** 4.4 seconds of clock with five applications side by side on four cores: 2 to 3 to open, the rest for about 170 presses of 60 ms. 221 of 1,090 were walked to the very end in 200 presses; the small ones nearly all.

## Is it any good? (the worlds 20000 to 21249, numbers not used while building)
| Form | The readers' cause | Found by itself | |
|---|---|---|---|
| 23e5edce20 | 02 two steps of a yes, one person | yes, 23 worlds | made small, RAN |
| | 08 the linked record went elsewhere; 30 one that links here ended otherwise | yes, 41 and 51 | made small, RAN |
| | 07 lines asked for when they are held; 10 a step writes where nobody may; 33 kept while agreed | yes, 18, 24 and 21 | made small, RAN |
| | 04 a line that the linked record has to have; 11 a step writes what the save refuses | yes, 4 and 2 | in the walk, not made small; 11 "to look at" |
| | 09, 26 locked, and the way back opens nothing | no | came in no world that read "nothing found" |
| | 13, 15 a button, and the new record's own save | no | refused in the walk, but the button went elsewhere in the same world; that form has no hints to hold a refusal against |
| | 01, 03 the one who says yes has left | no | wants a third person with another role: not made |
| | 18 own code; 34 more cases than are walked | cannot | it makes no programs, and at most five conditions |
| 5f70089d90 | what the system fills in counts as given | yes, a count, 36 worlds | three made small, RAN |
| | a role that may change only its own lines | yes, 19 | made small, RAN |
| a1e291cbad | T04 its own earlier act moved the linked record | yes, 3 | made small, RAN (1b, 1c) |
| | T18 a step writes a box nobody can write | yes, 7 | made small, RAN (4a) |
| | T15 lines asked for too late | yes, 16 | made small, RAN (8a) |
