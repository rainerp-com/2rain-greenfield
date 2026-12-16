# BUILDER-STAFF-BOOKS-START-1 — Locate the first books setup refusal for a signed-in owner

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

The fixture owner has the two application permissions and lacks the separate ledger configuration permission. Staff submitted a confirmed books start and three account requests. Each returned ledger.unavailable. The books, accounts and consumed approvals remained unchanged.

## Decisions

The staff fixture provisions ordinary application and runtime permissions. This refusal test does not prove a grant would be sufficient or that the action is available from a blank company. No permissions changed.

## Slices

[Implementation at `1a3208346`](https://github.com/rainerp-com/2rain-greenfield/commit/1a3208346fce0f667caa627f2ab2b2a94eb5c353). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49853549526/job/153619285429).

## Controls

The test checks the active operation bindings, company revision, held permissions, each refusal and persisted state independently.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-BOOKS-START-1","base":"3222d12b19399144339de2641a4f1bbb0e6b6484","head":"1a3208346fce0f667caa627f2ab2b2a94eb5c353","changedPaths":["test/postgres/staff-books-start.test.ts"],"symbols":[]}
```
