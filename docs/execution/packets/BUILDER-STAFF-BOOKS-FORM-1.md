# BUILDER-STAFF-BOOKS-FORM-1 — Confirm a books start change and a new account from the company page

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The owner opened the two tasks on the released company page. The test submitted rendered fields and confirmed each prepared task. It checked a change to the existing start date, the new account code and label, account kind, stored approvals and retries.

## Decisions

The test sends form requests to the pilot server with an existing session and company. It keeps a task on one instance. A fixture supplies the company configuration role. This does not verify a blank-company setup, browser interaction or permission provisioning.

## Slices

[Implementation at `10cab5146`](https://github.com/rainerp-com/2rain-greenfield/commit/10cab5146bd6a6fd1565c1b3ff46a4d43b0baab6). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870284504/job/153678546246).

## Controls

Without the ledger configuration grant both tasks refused and left the books unchanged. With the test role the same forms succeeded. Submitting either confirmation a second time left the accounts, start date and approval counts unchanged.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-BOOKS-FORM-1","base":"19c1ec09dc1cbb95960a4538d9b384a2a1515616","head":"10cab5146bd6a6fd1565c1b3ff46a4d43b0baab6","changedPaths":["test/helpers/staff-books-form.ts","test/postgres/staff-books-start.test.ts"],"symbols":[]}
```
