// postgres-suite: postgres-286 (estimate 140 s)
/**
 * QUANTITY-1, slice (c): the figures of today beside the one account, on
 * PostgreSQL. Generated histories of slips, returns, presses, issues, credits
 * and voids, also two at once, held against the plain model as well, so that
 * the account is right and not only the same. The cases the walk cannot make
 * are in `line-account-cases`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { LineAccount } from '../../packages/canonical-model/src/line-account.js';
import { COMPANY } from '../agent/agent-world.js';
import { besideOf, differences } from '../helpers/line-account-beside.js';
import { NS, ORDER } from '../helpers/taken-billing-fixture.js';
import type { Model } from '../helpers/taken-credit-model.js';
import { walkOrder } from '../helpers/taken-credit-walk.js';
import {
  issueCredit,
  withCreditedBills,
} from '../helpers/taken-credit-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** The same figures from the plain model, which knows no code. */
function told(m: Model) {
  const credited = (claim: number) =>
    m.credits
      .filter((c) => c.live && c.claim === claim)
      .reduce((n, c) => n + c.quantity, 0);
  const live = m.claims.flatMap((c, k) => (c.live ? [{ ...c, k }] : []));
  const on = (slip: number) => live.filter((c) => c.slip === slip);
  const charged = (slip: number) =>
    on(slip).reduce((n, c) => n + c.quantity - credited(c.k), 0);
  const total = (of: (out: number, slip: number) => number) =>
    m.slips.reduce((n, out, slip) => n + of(out, slip), 0);
  const above0 = (n: number) => Math.max(0, n);
  return {
    out: total((out) => out),
    toTake: m.ordered - total((out) => out),
    billed: live.reduce((n, c) => n + c.quantity, 0),
    credited: live.reduce((n, c) => n + credited(c.k), 0),
    overBilled: total((out, slip) => above0(charged(slip) - out)),
    kept: total((out, slip) =>
      on(slip).length ? above0(out - charged(slip)) : 0,
    ),
    toBill: total((out, slip) => (on(slip).length ? 0 : out)),
  };
}
const said = (a: LineAccount) =>
  Object.fromEntries(
    (
      [
        'out',
        'toTake',
        'billed',
        'credited',
        'overBilled',
        'kept',
        'toBill',
      ] as const
    ).map((key) => [key, Number(a[key].quantity ?? NaN)]),
  );

test('QUANTITY-1: the figures of today beside the one account', async (t) => {
  await withCreditedBills('line-account', async (company) => {
    const {
      runtime,
      reader,
      positions,
      partBack,
      billedSeven,
      credit,
      confirm,
    } = company;
    const beside = (recordId: string) =>
      runtime.entry.run(MANAGER, (view) =>
        besideOf(view, reader, positions, COMPANY, {
          entityId: `${NS}entity.${ORDER}`,
          recordId,
        }),
      );

    await t.test('generated histories, also two at once', async (walked) => {
      const counts = { steps: 0, pairs: 0, refused: 0 };
      const met = new Map<string, number>();
      let compared = 0;
      for (const seed of [21, 22, 23, 24, 25, 'stand-in'] as const)
        await walkOrder(
          company,
          seed,
          `Beside ${String(seed)}`,
          counts,
          new Set(),
          14,
          async (id, model, turn, before, accepted) => {
            const both = await beside(id);
            const at = JSON.stringify({ seed, turn, model });
            assert.deepEqual(differences(both), [], at);
            const now = told(model);
            assert.deepEqual(said(both.accounts[0]!), now, at);
            compared += 1;
            for (const [key, value] of Object.entries(now))
              if (value > 0) met.set(key, (met.get(key) ?? 0) + 1);
            // What the press of today bills anew is what was "to bill".
            const drafted = model.claims.slice(before.claims.length);
            if (
              turn.length === 1 &&
              turn[0]!.kind === 'press' &&
              accepted[0] &&
              drafted.length
            ) {
              const was = told(before);
              const again = drafted
                .filter((c) =>
                  before.claims.some((b) => b.live && b.slip === c.slip),
                )
                .reduce((n, c) => n + c.quantity, 0);
              assert.equal(
                drafted.reduce((n, c) => n + c.quantity, 0) - again,
                was.toBill,
                at,
              );
              assert.equal(now.toBill, 0, at);
            }
          },
        );
      walked.diagnostic(
        JSON.stringify({ ...counts, compared, met: Object.fromEntries(met) }),
      );
      for (const key of ['overBilled', 'kept', 'toBill', 'credited'])
        assert.ok((met.get(key) ?? 0) > 2, `${key} was met`);
    });

    await t.test(
      'a credit without a quantity settles no goods in either',
      async () => {
        const sold = await billedSeven('Money back');
        await partBack(sold.id, sold.slip, '2');
        await confirm(
          issueCredit,
          await credit(sold.bill, sold.billLine, '10'),
        );
        const both = await beside(sold.id);
        assert.deepEqual(differences(both), []);
        const [a] = both.accounts;
        assert.equal(a!.overBilled.quantity, '2');
        assert.equal(a!.moneyBack, 1000n);
      },
    );
  });
});
