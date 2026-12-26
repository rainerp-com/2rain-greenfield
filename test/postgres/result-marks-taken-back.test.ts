// postgres-suite: postgres-632 (estimate 150 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BILL_SHOP,
  CREDIT_SHOP,
  CREDITED,
  CREDITED_LINE,
  type MarksWorld,
  withShopSwitched,
} from '../helpers/result-marks-world.js';

const DAY = '2025-01-10';
const sell = async (
  w: MarksWorld,
  owner: string,
  amount: string,
  shop?: string,
  months?: number,
) => {
  const made = await w.document(
    'fee_note',
    owner,
    DAY,
    [{ amount, ...(months && { from: DAY, months }) }],
    undefined,
    undefined,
    shop ? { [BILL_SHOP]: shop } : {},
  );
  await made.issue(amount);
  return made;
};

// CREDIT-LINE-ACCOUNT-1: a credit follows what its invoice was issued with. The
// owner takes “Result by: Shop” back; North's invoice is still North's.
test(
  'the owner takes “Result by: Shop” back: a credit still lowers the shop of its invoice',
  { timeout: 1_200_000 },
  async () => {
    await withShopSwitched(
      'marks-taken-back',
      'lines',
      async (w, kind) => {
        const owner = await w.company();
        const North = await w.shop(owner, 'North');
        const before = await sell(w, owner, '70', North);
        await kind.on();
        const sold = await sell(w, owner, '100', North);
        const shops = () => w.byShop(owner, { North });
        assert.deepEqual(await shops(), { North: -10_000, '-': -7_000 });
        const credit = (of: Awaited<ReturnType<typeof sell>>, amount: string) =>
          w.document(
            'credit_note',
            owner,
            DAY,
            [{ amount, links: { [CREDITED_LINE]: of.lineIds[0]! } }],
            undefined,
            undefined,
            { [CREDITED]: of.recordId },
          );
        // Issued while there was no kind: unmarked, also with the kind on.
        await (await credit(before, '20')).issue('20');
        assert.deepEqual(
          await shops(),
          { North: -10_000, '-': -5_000 },
          'a credit marked income that had no mark',
        );
        await kind.back();
        const back = await credit(sold, '40');
        await back.issue('40');
        assert.deepEqual(
          await shops(),
          { North: -6_000, '-': -5_000 },
          'a credit left the income on the shop it was booked for',
        );
        await back.void();
        assert.deepEqual(await shops(), { North: -10_000, '-': -5_000 });
        // An invoice of today has no mark, and neither has its credit.
        const plain = await sell(w, owner, '30', North);
        await (await credit(plain, '10')).issue('10');
        assert.deepEqual(await shops(), { North: -10_000, '-': -7_000 });
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);

test(
  'the same with months: a credit note takes the one shop of the months it shortens',
  { timeout: 1_200_000 },
  async () => {
    await withShopSwitched(
      'marks-months-back',
      'months',
      async (w, kind) => {
        await kind.on();
        const owner = await w.company();
        const North = await w.shop(owner, 'North');
        const sold = await sell(w, owner, '100', North, 2);
        const credit = (shop?: string) =>
          w.document(
            'credit_note',
            owner,
            DAY,
            [{ amount: '40' }],
            sold.recordId,
            undefined,
            shop ? { [CREDIT_SHOP]: shop } : {},
          );
        // While the kind is on, the paper names its shop itself.
        assert.notEqual(
          await w.said(credit().then((c) => c.review())),
          'admitted',
          'a credit note without the shop of its months was taken',
        );
        await kind.back();
        const back = await credit();
        await back.issue('40');
        // Its whole amount comes off North now; the months give it back as they run.
        assert.deepEqual(
          await w.byShop(owner, { North }),
          { North: 4_000 },
          'a credit note left the shop of its months',
        );
        await back.void();
        assert.deepEqual(await w.byShop(owner, { North }), {});
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);
