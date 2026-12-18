# CI-POSTGRES-IMAGE-1 — Recover a throttled public PostgreSQL test image pull

Status: Merged in [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) at `7444d0c41`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870

## Claims

Retry once at the public mirror with the same PostgreSQL digest and command after a missing image and a recognized Docker Hub rate limit. The integrated revision also recognizes a denied public manifest.

## Decisions

Unknown errors propagate. Hosted test success alone cannot identify which registry served the image.

## Slices

[Implementation at `449df6613`](https://github.com/rainerp-com/2rain-greenfield/commit/449df66132dd4db3402cf279a78a8eed0dee5016). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49900277642).

## Controls

Controls change the digest and permit retry without a missing image. Both failed as expected and passed after restoration.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870) checks the integrated tree at `37fa78b7a`.

## Test it yourself

Run `node --import tsx --test test/architecture/dependency-boundaries.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-POSTGRES-IMAGE-1","base":"c9e2a5dc5c2ddbf69242e4a6ed1a867631ca31be","head":"449df66132dd4db3402cf279a78a8eed0dee5016","changedPaths":["test/architecture/dependency-boundaries.test.ts","test/evidence/CI-POSTGRES-IMAGE-1.expected-red.json","test/helpers/postgres.ts"],"symbols":[]}
```
