// postgres-suite: postgres-677 (estimate 220 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, work in sections: a deposit of 1,000.00 against
 * sections of 4,000.00 and 6,000.00 comes off as 400.00 and 600.00, to the
 * cent, and nobody types a share. "Finish" bills all of a section.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BILL, DEAL, SECTION, WORK } from '../helpers/proof2-make-contract.js';
import { office, type Priced } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { SECTION_STEPS } from '../helpers/stage-bills-sections.js';

test('a deposit follows its sections', { timeout: 900_000 }, (t) =>
  withMakeWorld('stage-bills-sections', SECTION_STEPS, async (w) => {
    await w.books();
    const o = office(w, await w.party('Customer A'));
    /** Agreed with its deposit, and each section in work. */
    const working = async (
      name: string,
      deposit: string,
      ...agreed: string[]
    ) => {
      const deal = await o.deal(
        name,
        agreed.map((one, at): Priced => ({
          name: `S${String(at)}`,
          agreed: one,
        })),
      );
      await w.edit(DEAL, deal.id, { deposit_agreed: deposit });
      await o.move(DEAL, deal.id, 'agree');
      for (const { id } of deal.sections) await o.startByHand(deal.id, id);
      return deal;
    };
    const finish = (id: string) => w.move(SECTION, id, 'finish');
    /** What each bill line of these sections says, by its section's name. */
    const lines = async (name: string) => {
      const said: string[] = [];
      for (const { recordId } of await o.all(BILL))
        for (const { values } of await o.linesOf(BILL, recordId))
          for (const value of Object.values(values))
            if (typeof value === 'string' && value.startsWith(`${name} `))
              said.push(value);
      return said.sort();
    };

    await t.test('1,000.00 is 400.00 and 600.00', async () => {
      const deal = await working('One', '1000', '4000', '6000');
      await finish(deal.sections[0]!.id);
      await finish(deal.sections[1]!.id);
      assert.deepEqual(await lines('One'), [
        'One S0: 100 % of 4,000.00; deposit to take off this bill 400.00',
        'One S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
      ]);
    });

    await t.test('the last one first: the same', async () => {
      const deal = await working('Two', '1000', '4000', '6000');
      await finish(deal.sections[1]!.id);
      await finish(deal.sections[0]!.id);
      assert.deepEqual(await lines('Two'), [
        'Two S0: 100 % of 4,000.00; deposit to take off this bill 400.00',
        'Two S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
      ]);
    });

    await t.test('the last one billed takes the odd cent', async () => {
      const deal = await working(
        'Three',
        '1000',
        '3333.33',
        '3333.33',
        '3333.34',
      );
      for (const { id } of deal.sections) await finish(id);
      assert.deepEqual(
        (await lines('Three')).map((one) => one.split(' ').at(-1)),
        ['333.33', '333.33', '333.34'],
      );
    });

    await t.test('one that is only offered takes no part', async () => {
      const deal = await working('Four', '1000', '4000', '6000');
      const offered = await o.section(deal.id, {
        name: 'Four offered',
        agreed: '10000',
      });
      await w.move(SECTION, offered.id, 'ask');
      for (const { id } of deal.sections) await finish(id);
      assert.deepEqual(
        (await lines('Four')).map((one) => one.split(' ').at(-1)),
        ['400.00', '600.00'],
      );
    });

    await t.test(
      'billed to 90 %: it keeps its part, the rest is shared',
      async () => {
        const deal = await working('Five', '1000', '4000', '6000');
        const [a, b] = deal.sections;
        await o.billUpTo(b!, '90');
        const late = await o.section(deal.id, {
          name: 'Five late',
          agreed: '2000',
        });
        // An extra: asked, approved, and taken up with its own work order.
        await w.move(SECTION, late.id, 'ask');
        await w.edit(SECTION, late.id, { answer: 'Yes' });
        await w.move(SECTION, late.id, 'approve');
        await w.create(
          WORK,
          { name: 'Late' },
          { section: late.id, project: deal.id },
        );
        await w.move(SECTION, late.id, 'start_the_extra');
        // 400.00 is left for 4,000.00 and 2,000.00: 266.66 and 133.34.
        await finish(a!.id);
        await finish(late.id);
        await finish(b!.id);
        assert.deepEqual(await lines('Five'), [
          'Five S0: 100 % of 4,000.00; deposit to take off this bill 266.66',
          'Five S1: 100 % of 6,000.00; deposit to take off this bill 600.00',
          'Five late: 100 % of 2,000.00; deposit to take off this bill 133.34',
        ]);
      },
    );
  }),
);
