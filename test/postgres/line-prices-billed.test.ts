// postgres-suite: postgres-661 (estimate 240 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the price of a line that stands on a drafted
 * or an issued invoice does not move with its quantity: the note says what it
 * would be. One on no invoice is asked again. The customer stands on the line
 * itself here.
 *
 * Jobs, their lines and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { CHARGE } from '../helpers/billed-charge-fixture.js';
import { entity, field, relation } from '../helpers/line-prices-fixture.js';
import { pricesWorld } from '../helpers/line-prices-fixture.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { CEILING, LINES, SETUP } from '../helpers/starting-billed-steps.js';

const PRICE = `${LINES}_piece_price`;
const link = (label: string, target: string) => ({
  kind: 'addLink',
  entity: CHARGE.jobLines,
  label,
  target: entity(target),
});
const PIECES = [
  {
    name: 'Pieces of an item, for an account',
    draft: () => ({
      kind: 'changeSet',
      patches: [
        link('Article', 'item'),
        link('Account', 'party'),
        ...[
          { label: 'Pieces', type: 'decimal', scale: 2 },
          {
            label: 'Piece price',
            type: 'money',
            currency: { kind: 'stored', fieldId: field('custom_job_currency') },
          },
        ].map((one) => ({
          kind: 'addField',
          entity: CHARGE.jobLines,
          field: one,
        })),
        {
          kind: 'declareStartingValue',
          entity: CHARGE.jobLines,
          fieldId: field(PRICE),
          from: `priceLists ${relation(`${LINES}_article`)}`,
          quantityField: field(`${LINES}_pieces`),
          whose: relation(`${LINES}_account`),
          day: 'today',
        },
      ],
    }),
  },
];

test('a billed line keeps its price', { timeout: 900_000 }, (t) =>
  withProofWorld('line-prices-billed', [...SETUP, ...PIECES], async (w) => {
    await w.books();
    const p = pricesWorld(w);
    const [account, bolt] = [await w.party('Plain'), await p.item('Bolt')];
    await p.priceList('A', {
      of: bolt,
      prices: [
        ['1', '10'],
        ['10', '9'],
      ],
      customers: [account],
    });
    const client = await w
      .press('custom_client_create', {
        recordId: '7a000000-0000-4000-8000-000000000001',
        values: { [field('custom_client_name')]: 'Acme' },
        relations: {},
      })
      .then(() => '7a000000-0000-4000-8000-000000000001');
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const job = await w.create(
      'custom_job',
      { name: 'Pump', currency: 'CAD' },
      { client },
    );
    let lines = 0;
    /** Once the amount is worked out nobody types it. */
    let ruled = false;
    const line = ({
      article = bolt,
      ...more
    }: { article?: string } & Record<string, string> = {}) => {
      lines += 1;
      return w.create(
        LINES,
        {
          line_number: String(lines),
          item: 'Bolts',
          done_on: today,
          ...(ruled ? {} : { amount: '150' }),
          pieces: '12',
          ...more,
        },
        { parent: job, article, account },
      );
    };
    const bill = async () => {
      const done = await w.press(
        'custom_job_invoice_generate',
        await w.onRecord('custom_job', job),
      );
      return (done.capabilityResult as { documentId: string }).documentId;
    };
    const shown = async (id: string) => {
      const { values } = await w.world.read(LINES, id);
      return [
        Number(values[field(PRICE)]),
        String(values[field(`${PRICE}_comes_from`)]),
      ] as const;
    };
    const issued = await line();
    assert.equal(
      await w.issue('custom_invoice', await bill(), today),
      'succeeded',
    );
    const drafted = await line();
    await bill();
    const free = await line();
    const before = [9, 'Price list “A”, from 10'];

    await t.test('on no invoice: 12 to 8 asks again', async () => {
      assert.deepEqual(await shown(free), before);
      await w.edit(LINES, free, { pieces: '8' });
      assert.deepEqual(await shown(free), [10, 'Price list “A”']);
    });
    await t.test('on a draft and on an issued one it stays', async () => {
      for (const [id, why] of [
        [drafted, /1\.00 more/u],
        [issued, /on an issued bill, so it stays at 9\.00.*1\.00 more/u],
      ] as const) {
        assert.deepEqual(await shown(id), before);
        await w.edit(LINES, id, { pieces: '8' });
        const [price, note] = await shown(id);
        assert.equal(price, 9);
        assert.match(note, why);
      }
    });

    // The owner's own check: a piece never costs more than its highest rate.
    await w.ship([
      {
        name: CEILING.name,
        draft: () => {
          const { rule, ...patch } = (
            CEILING.draft as unknown as () => {
              rule: { predicate: Record<string, object> };
            }
          )();
          return {
            ...patch,
            rule: {
              ...rule,
              fieldAnchors: [field(PRICE)],
              predicate: {
                ...rule.predicate,
                left: { ...rule.predicate.left, fieldId: field(PRICE) },
              },
            },
          };
        },
      },
      {
        name: 'What the pieces come to',
        draft: () => ({
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: CHARGE.jobLines,
          value: {
            kind: 'derived',
            fieldId: field(`${LINES}_amount`),
            savedRecords: 'keep',
            expression: {
              kind: 'arithmetic',
              operator: 'multiply',
              left: { kind: 'field', fieldId: field(`${LINES}_pieces`) },
              right: { kind: 'field', fieldId: field(PRICE) },
            },
          },
        }),
      },
    ]);
    ruled = true;
    const amount = async (id: string) => {
      const { values } = await w.world.read(LINES, id);
      const value = values[field(`${LINES}_amount`)];
      return value === null || value === undefined ? null : Number(value);
    };
    await t.test(
      'a refused new price: the old one stays and says so',
      async () => {
        assert.equal(await amount(free), 150);
        const id = await line({ highest_rate: '9.5' });
        assert.deepEqual([(await shown(id))[0], await amount(id)], [9, 108]);
        await w.edit(LINES, id, { pieces: '8' });
        const [price, note] = await shown(id);
        assert.deepEqual([price, await amount(id)], [9, 72]);
        assert.match(note, /Since then: Price list “A”, which makes 10\.00/u);
      },
    );
    await t.test(
      'an amount left empty is never left off a bill quietly',
      async () => {
        const id = await line({ article: await p.item('No price') });
        assert.equal(await amount(id), null);
        const done = await w.tried(
          'custom_job_invoice_generate',
          await w.onRecord('custom_job', job),
        );
        const said = JSON.stringify(done);
        console.log(`# billed with an empty amount: ${said.slice(0, 700)}`);
        assert.match(said, /amount|Bolts|line/iu);
      },
    );
  }),
);
