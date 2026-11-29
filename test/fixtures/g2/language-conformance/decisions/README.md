# Language-coverage decisions, one file per packet (HOT-FILES-1)

A packet that changes language coverage adds `decisions/<PACKET-ID>.json` here
and edits no shared file:

```json
{
  "packet": "<PACKET-ID>",
  "rationale": {
    "unobserved": "One reviewed sentence: what entered or left this set and why."
  },
  "obligationKinds": ["authoredLanguage:$.example[].newAxis"]
}
```

- `rationale` keys are the decision categories (`observedRelationScope`,
  `observedOutsideRelationScope`, `unobserved`); each sentence is appended to
  that decision's rationale in `../coverage-decisions.json`, in file-name order.
- `obligationKinds` names the new obligation kinds the packet reviewed; build
  mode refuses a kind no reviewed list names.
- `acceptedButUnhonoredObligationIds` (optional) adds to the defect inventory.
- No digest is written anywhere in build mode: preflight and
  `check:language-coverage` derive them. Strict mode reads
  `../coverage-digests.json` (`PREFLIGHT_WRITE_DIGESTS=1 node --import tsx
test/helpers/preflight-language-coverage.ts`).

Loader: `test/helpers/language-coverage-decisions.ts`.
