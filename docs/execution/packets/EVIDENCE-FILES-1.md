# EVIDENCE-FILES-1

Status: DONE (GATE packet; .github/workflows is Critical, awaiting its one review)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46222396084
Tip (workflow commit): 55109426018460b6da8375153062d9dbef506ede on packet/EVIDENCE-FILES-1
Green proof: mode=files, files=test/postgres/open-items.test.ts: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46216374964 — success, 2m 18s wall (02:33:44 to 02:36:02 UTC)
Fail-fast proof: files=test/postgres/does-not-exist.test.ts: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46216377622 — failure in 12s at the validate job, before any install
What changed: evidence.yml gains `files` input, `files` choice option and jobs select-files (validates: 1-5 paths, `test/…​.ts`, no `..`, present at ref) and files (one matrix job per file, 20 min, spec reporter, full output tee'd and uploaded as files-output-<sha>-<file>). Existing modes, concurrency group and `contents: read` untouched.
Also: header comment in evidence.yml; one line in AGENTS.md §5; test/architecture/evidence-on-demand.test.ts pin extended (optional files input, two new checkouts, two job names, three input-use lines).
Review focus: the validate script's regex and env-only input handling; the matrix JSON built from validated paths; no existing job's `if` changed.
Note: preflight's lock-observability step fails here under root (two "cannot record its lease" tests expect a permission refusal); unrelated to this diff.
