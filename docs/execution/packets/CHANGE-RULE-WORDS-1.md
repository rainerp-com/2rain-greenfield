# CHANGE-RULE-WORDS-1 names only a real reverse step

Status: BUILT
CI tier: pull request

## For the owner

Ending a posting rule leaves earlier entries in the books. The change
review names the reverse action on that type if it has one. Otherwise
it says the rule has no reverse step.

## Checks

The shared review reads the lifecycle declared by the company. It has no
new actions, permissions or posting behavior. Use the case “ending a
posting rule offers only the reverse step that it has” in live-change.
It covers a named action, a missing action and one on another type.
The combined test passed. The deliberate break is change-rule-no-reverse.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-RULE-WORDS-1",
  "base": "600c559852930b27daffb78039e5308b093da65c",
  "head": "a003190360f73b6fdda0c5d947095e6b7205639d",
  "changedPaths": [
    "packages/customization/src/live-change-words.ts",
    "test/evidence/CHANGE-RULE-WORDS-1.expected-red.json",
    "test/unit/live-change.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/customization/src/live-change-words.ts",
      "name": "liveChangeWords"
    }
  ]
}
```
