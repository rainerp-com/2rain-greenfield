Verdict: ACCEPT
76daaa135bc532ef613d082a843b908094ca16a3

Read in full by the orchestrator: three places use the helper that is already there (withoutTrailing), which gives the same result as the pattern it replaces for every text; one comment; two test helpers. No amount, id, message or migration changes.
Filed: module-runtime-interpreter.ts, validateMutationInput, still has the pattern on a request value: the joining lane replaces it with the same helper.
