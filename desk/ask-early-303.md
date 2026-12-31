by M-1, 2026-12-31T04:32Z

Please start the early check of BATCH-303 (agreement early-check) at 84ce67562aaaa5910c2c287e586c4bdd02900352 on packet/BATCH-303: the 29 database tests that broke most often, and these 11:
test/postgres/place-plan.test.ts test/postgres/place-plan-fit.test.ts test/postgres/booking-set-times-page.test.ts test/postgres/closed-parts-in-sets.test.ts test/postgres/count-button.test.ts test/postgres/upgrade-not-locked-out.test.ts test/postgres/staff-upgrade-storage-waits.test.ts test/postgres/workflow-asked-values.test.ts test/postgres/fee-with-time-prices.test.ts test/postgres/asked-when-kept.test.ts test/postgres/record-facts-linked.test.ts
Green here already: the four suites compiler, integration, agent, contracts at 95d22076de, both type checks there, and the join read twice (ACCEPT at 95d22076de). Not JOINED yet: 298 and 301 land first, and pieces still come. It holds 302 whole.
