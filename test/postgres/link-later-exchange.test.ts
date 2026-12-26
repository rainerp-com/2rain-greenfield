// postgres-suite: postgres-680 (estimate 260 s)
/**
 * LINK-SET-LATER S3, C3: the record an exchange is written down as is for the
 * customer of its hire, for the exchange wrote him there. It never goes to
 * another one: what is billed from it would go with it. One that a person
 * typed may.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { HIRE, SWAP } from '../helpers/exchange-asks-steps.js';
import { withAsks } from '../helpers/exchange-asks-world.js';
import { SWAP_STEPS } from '../helpers/link-later-exchange.js';
import { linkLaterPages, reasonOf } from '../helpers/link-later-world.js';

test('the swap of a hire', { timeout: 1_200_000 }, () =>
  withAsks(
    'link-later-exchange',
    async (w, a) => {
      const { runtime } = w.app;
      const pages = linkLaterPages({
        run: (actor, body) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            body,
          ),
        gateway: runtime.linkChanges,
      });
      const oak = await w.party('Oak Hill');
      const hire = await a.agreed(a.pumps.s1);
      await hire.out();
      const { done } = await a.pressed(hire, a.pumps.s2, 'The seal leaks');
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      const [swap] = await a.swaps(hire.id);
      const said = await pages.look(pages.ask(SWAP, 'customer', swap!.id, oak));
      // Its two trips stand as well; the hire it is of is among the reasons.
      assert.equal(reasonOf(said), 'made made from', JSON.stringify(said));
      assert.ok(said.kind === 'refused');
      assert.equal(
        said.rests!.find(({ how }) => how === 'from')?.record?.recordId,
        hire.id,
      );

      const typed = await w.create(
        SWAP,
        { name: 'By hand' },
        { customer: await w.party('Maple Farm') },
      );
      assert.equal(
        reasonOf(await pages.change(pages.ask(SWAP, 'customer', typed, oak))),
        'changed',
      );

      // B2: out and back again, and no button bills it: an invoice typed by
      // hand would. Whoever had it owes 5 days at 90.00, 450.00.
      const other = await a.agreed(a.pumps.s3);
      await other.out();
      const at = pages.ask(HIRE, 'customer', other.id, oak);
      assert.equal(reasonOf(await pages.look(at)), 'out');
      await other.back();
      assert.equal(
        reasonOf(await pages.look(at)),
        'used',
        'use that nobody billed yet was taken for free',
      );
    },
    SWAP_STEPS,
  ),
);
