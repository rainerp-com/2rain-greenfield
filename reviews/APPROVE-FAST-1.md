Verdict: ACCEPT
b3e423259cd0fb12989df41c3064246a465fa7f1

Independent read against c6152bfa7c. The checks of frozen inputs and of form output still need their hosted results. No speed measurement by this reader.

- The validation shortcut applies only to a parsed package. I checked the identity held by the canonical parser, the freeze, and the exception for compile references. A mutable or unrecognised design still takes the checked path.
- The formula projection keeps successful parses by input identity only when the whole input is frozen plain data. Nested property descriptors prevent a changing getter from passing that test. Mutable data, rejected input and new objects are checked afresh. The reused result is frozen too. A business date is still read on each call.
- The list of possible step targets is shared only within a single successful form request. Failed attempts can retry. No list of grants or of company data survives into another request.
- I saw no change to a posting, a release decision or an approval requirement.

## For the owner

Two forms in one visit can use the same list of choices. A later visit still sees a change made in between. The form timing alone cannot tell us how long Approve takes.
