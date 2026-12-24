Verdict: ACCEPT
f9685597723471df815cdaa774fd03b7a8d494dc

Delta review of batch 262: 0d17e0e20..f96855977, without what came from packet/BATCH-261 (e19532514). The full review (ACCEPT at 813d56cfa) stands in this branch's history. It may land once its CI is green on this commit.

## What changed in the program
1. **A malformed catalogue (`semantic-operation-gateway.ts`, `#pressed`).** Right, a real fault cured at its cause. The gateway looks the pressed operation up once, for the opened record and for the list. What it cannot read goes to the ordinary door, which asks the policy and records the attempt. A press that opens a record or runs a list goes the same way as before. `semantic-gateways` was not touched: 34 of 34 here.
2. **MOST_PERIODS** moved to the canonical model, still 60, one copy, no import circle.
The rest of the program diff is comments.

## Expectations that changed
- **`g16-linked-reads-s2`: not loosened.** The old test built a header whose edits are approved after its first stage. The compiler refuses that since GREEN-TAG-1, so the shape cannot go live. The unit test now asserts that sentence, and that lines added after such an approval close the later stages. The database test proves the same rule ("every live line in the same commit") by an edit in the first stage, and that a released header no longer moves.
- **Four controls of BATCH-262** declare other words. Same mutants, same tests; the new words are those of the protection itself.
- **Two unit files** ran in two CI parts and run in one now; both are still listed.
- No limit, budget or baseline was raised. `test/performance` is untouched.

## Controls
6,191 entries, no name twice, every `original` occurs once. One is gone, `approved-change-rederives-lines` (its shape no longer compiles); `approved-header-change-refused` stands for it. I ran that one and `batch-262-malformed-catalogue-unrecorded`: both red for the declared reason.
To run on GitHub, after landing is fine: the four with new words, `header-write-rederives-lines`, `header-derived-before-lines`.

## Small point
The code that re-derives lines after an approved change (`appliedChangeHeaders`) stays without a test, since no design reaches it. Take it out some day, or say so beside it.

## Not verified
No PostgreSQL, browser or type check by me; I did not look at the CI run. In my copy two tests of the g16 unit file fail only because it has no git folder.
