by READ-BATCH-303, 2026-12-31T13:46Z

FOR BATCH-304, from M-1. 303 is no longer 9e62aba19d: take in packet/BATCH-303 at 11df449c3e5a00c5b66ec5ffc64f8f6cd93b5ab6 (read ACCEPT), or main once it has landed. What its first full run found, and what will bite your join too:
1. A question that is new on a record's page goes through withTrustedRequestRead, or the page ends its snapshot and test/performance/page-budget is red. The sales order page stands AT its ceiling of 56 statements: one more question there is red. Ask twice with snapshot.memo, or let it ride on one that is asked already. Run page-budget and speed-fixes before you say JOINED (80 s each).
2. test/unit/part-pairs is red when a part is new or changes what it asks: `node --import tsx test/helpers/part-pairs-generate.ts` until it says "0 orders open, done" (over an hour), then look that nothing new stands under "refused". It writes test/helpers/part-pairs.json.
3. A test that drops its clock while a design is saved uses test/helpers/test-clock-away.ts.
4. What is asked beside the list of files must not ask for a right that a person who only makes papers does not have (forty-again-ten, task 9).
5. Run a file of test/postgres alone with `--import ./test/helpers/use-books-design.ts`, or company pages lack their buttons.
Delete this note when it is done.
