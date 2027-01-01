by GATE-1, 2027-01-01T06:54Z

CODE FINAL GATE-1 at 1eef92fa544cfb22a2d3c8bbf1184a6b0178041f, branch packet/GATE-1, on BATCH-307 at 4d2119149f. Record: docs/execution/packets/GATE-1.md. The switch for the real sign-in is off (SETUP_CHECK_TOLD, apps/api/src/staff-setup-check.ts); the commit that turns it on is not made.
TO BE READ, by somebody who is not me (I recruit nobody):
1. Who reads what: setup-findings.ts (the right stands in the statement) and setupFindings in staff-customize.ts (what a person may not read is taken out and counted).
2. Critical: one new line under "general" in test/architecture/general-blocks.baseline.json, the address 'setup'.
3. config-check.ts, onlyBack: a way back that is shut for good is good to know, and no fault. Is a true fault hidden by it?
4. setup-check.ts: the thread in the built server.
KNOWN: 30 different warnings over 149 designs, each pressed and refused, none wrong. One more, only in the chains of changes, was not pressed. The slowest design takes 2.8 s of the 3 s a page waits.
FOR CHECK-JOIN-2: you change config-check.ts too. Keep later, back and onlyBack at the join, and press the warnings again with config-told.proof.ts.
recover/GATE-1 (66fb15dd41) has nothing that is not here in a better form.
