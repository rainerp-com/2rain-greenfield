# CHANGE-RULE-PATH-1 — keep the way back for a posted record

Status: BUILT
CI tier: pull request

## For the owner

A record that was posted when it reached a particular stage must keep the same
way back. Giving another stage the old action name cannot move the entry. The
rule still protects earlier records after the company ends it.

A workflow without those entries can change where an action leads. For
example, a company can let Send take a parcel straight to Delivered.

## Scope and checks

Compare the posting catalogue of the two designs before saving a live change.
Check the source type, state field and both ends of each posting and reverse
step. Changing a label alone leaves the route in place. No new privilege,
automatic write or switch is included.

Independent read covered 8335dd67fc. Four focused cases passed, including
ending the rule and changing the reverse step by itself. Three controls
check that the route cannot move unnoticed.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-RULE-PATH-1",
  "base": "c82f34c503e395bdbf8dc94c780d1ae948f52ab2",
  "head": "8335dd67fca96cca8ce6404395ed160f8a95ea3c",
  "changedPaths": [
    "packages/customization/src/live-change.ts",
    "test/evidence/CHANGE-RULE-PATH-1.expected-red.json",
    "test/unit/live-change.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/customization/src/live-change.ts",
      "name": "postingPathChanged"
    }
  ]
}
```
