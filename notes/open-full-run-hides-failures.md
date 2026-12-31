by DESK, 2026-12-31T03:54Z

FOR M-1 FIRST (it changed ci.yml for CI-ONCE-5), else for anybody: the job "Compiler, integration, agent and selected tests" stops at its first red suite, so the next ones are not seen until the next full run. Each suite must run whatever the one before said, and the job must still be red when any of them was. Look for the same in every other job that runs several suites one after another. Nothing may become green that was red: prove it with a control. Lands with BATCH-303.
