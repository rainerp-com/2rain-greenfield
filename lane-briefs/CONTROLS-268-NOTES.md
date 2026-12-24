# CONTROLS-268-NOTES
(11:20Z) Your first push (29b6f6526) is seen, thank you. More entries, the same rule:
9. `hc1-stop-not-priced`: also red in hire-corrections-down.test.ts: "the charge is to stop on day 10; a return on day 5 took that off and never happened: back on day 14 it is 300.00".
10. `parts-value-of-what-is-out`: also red in parts-settled.test.ts: "who may not read one of them is told that something is out, and not what".
11. `pause-resume` (BOOKING-1): also red in booking-commitments.test.ts: "HIRE-CORRECT-1: down time follows the real return also when the hand-over was corrected in between, and stays where somebody ended it".
12. `linked-doc-admission` was re-pointed after f8f94a506: run it once on the head.
Because `booking-commitments.test.ts` serves many entries of this batch: for EVERY entry of batch 268 whose `test.files` holds it (compare the manifests with origin/packet/BATCH-267), check by hand which tests go red, not only for those named here.
A second lane, FULL-268, works on packet/FULL-268 on the reds of the full run (product and tests). Do not touch its files.
