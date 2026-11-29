# X4-CONDITION-TRIGGERS fix-round check (Codex astra, read-only, code tip 2b4d6d64c)

Source: /home/rvham/2rain-missions/X4C-fix-check.result.txt (verbatim below).

FIX

F1 closed — One transaction writes true at r2, bumps r3 without a document, and writes false at r4. The poll emits no edge.  
F2 closed — Posting the currency-less draft before the first poll records `gap.unrevisioned` at r2 and starts no run.  
F3 closed — A NULL backfill followed by Alice’s label edit advances the cursor with `gap.unrevisioned` and no run under Alice.  
F4 closed — Between undocumented bumps at r2 and r5, the documented rise at r3 and fall at r4 produce one edge attributed to r3.  
F5 closed — A rise, fall, and 512 label saves span two pages. The poll retains the rise exactly once.  
F6 open — Archive, poll, restore, and poll now finds the restore edge. If capacity defers its start, rearchive the record and free capacity. The next poll starts the run on the archived record. [Initial check](/home/rvham/codex-review/X4C-fix-check/packages/postgres-provider/src/workflow-consumer.ts:1503) · [Deferred start](/home/rvham/codex-review/X4C-fix-check/db/migrations/0067_workflow_start_limits.sql:156)  
F7 closed — When B commits its twin before attribution, the document query sees the twin in the same snapshot and rejects B’s document for A.  
F8 closed under the gap ruling — Raising one of two baseline twins advances its cursor on a fresh connection and records a visible gap. The literal generation-zero start does not occur.  
F9 closed — After a machine consumes `once`, a stock item with the same UUID gets its own state and starts generation zero on its crossing.  
F10 closed — Removing the trigger, crossing, and restoring it before polling establishes a new activation anchor. The disabled-period write stays quiet.  
**New false fire.** Watch `required(A) AND required(B)`. Poll `(x,NULL)`. An undocumented r2 clears A. Alice fills B at r3 and clears it at r4. A backfill restores A to `x` without a revision. Edit A to `z` at r5, bump r6 without a document, then poll. Replay fires Alice’s r3 although no commit had both fields present. [Value interpolation](/home/rvham/codex-review/X4C-fix-check/packages/canonical-model/src/workflow-condition.ts:634)  
**New silent loss.** An engine creates a live row without a creation document. Commit a label edit at r2, activate `required(field)`, then document filling the field at r3 and clearing it at r4. The first poll advances through r4 with zero edges and zero gaps. Historical archive status is unknown, and replay silently drops r3. [Truth evaluation](/home/rvham/codex-review/X4C-fix-check/packages/canonical-model/src/workflow-condition.ts:657) · [Gap omission](/home/rvham/codex-review/X4C-fix-check/packages/canonical-model/src/workflow-condition.ts:746)  
**Controls.** All 16 mutation targets match live code exactly once. Every changed SQL mutation targets 0088 and retains every bound `$n`.  
Both new replay failures were reproduced in memory against the pre-fix and fixed code. SQL paths were inspected read-only. I found no new duplicate start, cross-company attribution, `SavedDateTime` coercion, or absent value read as zero.
## LEAD-C2 rulings (2026-11-29), fix round 2
Eight of ten closed; three production defects remain (F6 deferred start, a new false fire, a new silent loss). They share one cause: replay treats a value it does not KNOW as a value it knows. PRINCIPLE: replay state is three-valued. Every operand and the archive status are KNOWN only when a committed SUCCEEDED document at or after the cursor established it, or it is unchanged since the cursor with no undocumented revision in between. Anything else is UNKNOWN. A condition that evaluates over an UNKNOWN input is UNKNOWN. UNKNOWN never fires, is never read as false, and always records a visible gap (gap.unrevisioned or a new gap code you name) and re-baselines from the stored row.
- R1 (new false fire, workflow-condition.ts ~634): never interpolate an operand across an undocumented revision. After an undocumented revision, an operand is UNKNOWN until a document records its new value; an edge needs every operand KNOWN at that revision. F4 stays closed only where every operand is KNOWN.
- R2 (new silent loss, ~657/~746): a row with no creation document, an unknown historical archive status, or any other UNKNOWN input yields a visible gap, never "zero edges, zero gaps". Assert the review's exact sequence records the gap.
- R3 (F6, workflow-consumer.ts ~1503 / 0067 ~156): the live-record check runs at the moment a run actually STARTS, including a start deferred by capacity. A deferred start on a record archived since the edge does not start; it closes with a visible outcome (skip reason), not silently.
- R4 (F8, clarifying the round-1 ruling): the check's "closed under the gap ruling" is ACCEPTED. When a same-id twin exists, a visible gap and an advanced cursor (no generation-zero start) satisfy F8; the PRINCIPLE outranks the earlier "generation zero starts" wording. Do not reopen it.
