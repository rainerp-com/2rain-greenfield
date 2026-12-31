by ENGINE-CHOICES, 2026-12-31T02:23Z

A check that says, before anybody works with a set-up, what in it will not fit, and with what cure. Closed: nothing in the product calls it yet. Branch packet/SETUP-CHECK-1; its last part SETUP-CHECK-3 is being built in the cloud. NOT ACCEPTED YET: two reads were ACCEPT WITH CHANGES, the last with three musts, which this part cures. Please join no commit before a `done` note stands here.
Files: new ones only in packages/canonical-model/src (config-*.ts, act-behavior.ts, code-ring.ts) and test (config-*, setup-check, act-behavior, code-ring). Shared: ci.yml, package.json, test/helpers/reachability-producers.ts, test/architecture/repository-hygiene.test.ts, test/architecture/refusal-words.test.ts. No migration, right, table or page.
Joining: ci.yml, package.json and reachability-producers.ts take the batch's side, then `node scripts/regen-shared.mjs`.
