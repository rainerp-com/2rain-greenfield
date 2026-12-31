# NIGHT-CONTROLS-4: two break-it checks of batch 292 name every test they break

Status: BUILT
CI tier: pull request

- Tests only, no program file. Base b8ffbb94; GitHub run 52837044186 was red for these two.
- `count-speed-columns-stated`: "a release that names no movement table" falls because the mutant keeps the columns the row states, so that posting is let through. Declared; its refusal check now says so in its own words.
- `ics-receiver-takes-an-average`: both move tests ("without a movement", "moved twice") are refused at the closing "it goes" press with "Something changed since you read this", as every move under the mutant. Both declared (GitHub named only the first).
- Neither falls because of an earlier step: no fault of the program seen.
- Run red as declared and restored, sandbox, Node 22.22.2: these two, `count-speed-line-left-over`, `count-speed-move-line-left-over`, `count-speed-line-twice`, `count-speed-move-line-twice`.
- `check-expected-red.sh` (no run), eslint, prettier: green. Not run on GitHub.

Test it yourself: `bash scripts/check-expected-red.sh --run count-speed-columns-stated ics-receiver-takes-an-average` with PostgreSQL ready.
