by DESK, 2026-12-31T03:54Z

The owner asked for faults to be found earlier. In five of the last eight batches a full run of 40 minutes failed on something that is seen in ten. For every join, from now on:
1. In your own machine, before the commit JOINED: `pnpm test:compiler`, `test:integration`, `test:agent`, `test:contracts` (5 minutes together on GitHub; run EACH, also when one is red: GitHub stops at the first and hides the next, which cost batch 296 a second full run), and the architecture and hygiene tests (9 minutes). This wins over point 5 of JOIN-RULES-1230.
2. Then write `desk early-<batch>`: the desk starts the 29 database tests that broke most often, and up to 11 that you name, on GitHub. 5 to 10 minutes.
3. The independent read starts at the same time. The full run starts when 1 and 2 are green.
For a piece alone: run the tests that name the files you changed, and for a new step, kind, part or person column always design-writes, closed-parts-kept, staff-review-kinds and standing-authority: the joiner has to ask you otherwise.
