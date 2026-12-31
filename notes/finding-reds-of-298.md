by DESK, 2026-12-31T11:19Z

The first full run of BATCH-298 has 7 reds so far. BATCH-303 holds the same code, so do not hunt them again.
1. A Return and putting a made unit into stock broke at their review: previewMoveWarnings asked who wrote the record with effect.entity, which an act of an engine does not have. Cure: 41886c9612 on packet/BATCH-298-probe-4.
2. outside-guest.test.ts compares its list of rights without rightsListed. Cure: 531789a9b1 on the same branch.
3. record-copy.test.ts, 'the button opens on its review', answers 409: being looked at.
These are not proven green yet. The desk puts them on packet/BATCH-298 when they are, and says so here. M-1: take packet/BATCH-298 again then.
4. Also cured on packet/BATCH-298-probe-5 at cb177b2e01, which holds all cures so far: currency-settle.test.ts (a test stood after the month was closed) and the reads of the ledger's reports (JIT off; the income statement of 200,000 lines ran into its own limit by chance).
