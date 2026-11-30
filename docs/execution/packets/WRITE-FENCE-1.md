# WRITE-FENCE-1 · No business write commits under a release that is no longer live (X12-check B1)

Status: BUILT. Branch `packet/WRITE-FENCE-1`.
Fix round 3 (WF1-check G3): code tip `50020d3df91cba855631003afd383c1271a0712c`. A retry may activate if the attempt has no swap receipt. A swap without successful verification returns `CUSTOMIZE_ACTIVATION_UNVERIFIED`. A verified swap returns `activated` with its exact release ID and root. Unreadable evidence returns `CUSTOMIZE_ACTIVATION_UNCONFIRMED` after backoff.
Five PostgreSQL suites passed, including acknowledgment loss at both commits and R2 serving the last verified release after a restart. Local build typecheck, ESLint and Prettier passed. [Files evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46350016450)
F3, F4 and G2 reproduced their expected failures. The new G3 control discards a completed verification and fails the exact release assertion. All four restored runs passed. [Controls evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46350019939)

checklist: pass
1. The receipt read authorizes the execution principal under the tenant/environment attempt lock. Verification must match that attempt's pointer, release and fence.
6. Customize activation and rollback share the receipt-based retry. Explicit recovery can verify a pending swap.
7. The two suites that pin UNVERIFIED or UNCONFIRMED both passed. The R2 test is unchanged.
8. The G3 mutation changes a TypeScript predicate. Every bound SQL parameter remains referenced.
Fix round 2 (WF1-check G1–G2) established staff-session lock order and READ COMMITTED swap evidence. G3 resolves its lost-ack stop. [Round-two record](https://github.com/rainerp-com/2rain-greenfield/blob/80befc68fb01fd35400568d29868a2d8a02363e7/docs/execution/packets/WRITE-FENCE-1.md)
First-tenant obligations remain recorded in the [round-one record](https://github.com/rainerp-com/2rain-greenfield/blob/e33486c7a2bd2a611e7be7b91f600ce12d5aa674/docs/execution/packets/WRITE-FENCE-1.md) and the [lock-order exceptions](../../design-notes/WRITE-FENCE-1.md#lock-order--one-order-everywhere-a5-fix-round-lead-c2).
