// postgres-suite: postgres-121 (estimate 135 s)
import {
  plannedChanges,
  plannedProgress,
} from '../helpers/planned-line-progress.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { FABRICATOR_CHAIN } from '../fixtures/progress-chain.js';
import { configure, ownerChain } from '../fixtures/progress-customize.js';
import { errorBody, inChain } from '../helpers/progress-chain-suite.js';

test(
  'owner-built line progress nets returns, serializes bills and reverses a credit',
  { timeout: 900_000 },
  async (t) => {
    const changes = ownerChain(FABRICATOR_CHAIN);
    const configured = configure([...changes, ...plannedChanges()]);
    assert.ok(configured.status === 'applied');
    await inChain(
      t,
      FABRICATOR_CHAIN,
      async (suite) => {
        const {
          order,
          post,
          refusedPost,
          move,
          draft,
          kinds,
          remaining,
          readRemaining,
          nets,
          withoutReadGrant,
        } = suite;
        const src = await order('10');
        const read = () => remaining(kinds.bill + '_remaining', src);
        await post(kinds.receive, src, '10');
        await post(kinds.giveBack, src, '2');
        await post(kinds.bill, src, '5');
        const available = { cap: '8', consumed: '5', remaining: '3' };
        assert.deepEqual(await read(), available);
        await withoutReadGrant(kinds.reverse, async () => {
          const denied = await readRemaining(kinds.bill + '_remaining', src);
          assert.equal(denied.outcome, 'not-found');
          assert.deepEqual(denied.records, []);
        });
        assert.match(
          await refusedPost(kinds.bill, src, '4'),
          /PROGRESS_QUANTITY_EXCEEDED/u,
        );
        assert.deepEqual(await read(), available);
        const bills = [
          await draft(kinds.bill, src, '3'),
          await draft(kinds.bill, src, '3'),
        ];
        const results = await Promise.all(
          bills.map((d) => errorBody(move(d, 'issue'))),
        );
        assert.equal(results.filter((r) => r === null).length, 1);
        assert.match(
          results.find((r) => r !== null) ?? '',
          /PROGRESS_QUANTITY_EXCEEDED/u,
        );
        assert.equal((await nets(src))[kinds.bill], '8');
        const credit = await post(kinds.credit, src, '2');
        assert.deepEqual(await read(), {
          cap: '8',
          consumed: '6',
          remaining: '2',
        });
        await move(credit, 'reopen');
        assert.deepEqual(await read(), {
          cap: '8',
          consumed: '8',
          remaining: '0',
        });
        await plannedProgress(suite);
      },
      configured.authored,
    );
  },
);
