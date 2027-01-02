// postgres-suite: postgres-911 (estimate 170 s)
/**
 * CHANGE-MUST: a box that older records may lack is asked of every new one,
 * whichever way it is made: here a form, a file, a button, and an engine with an
 * insert of its own; an app outside and a workflow of the company's own stand in
 * `-app` and `-workflow`. On record types that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import { said, takesFile, withShop } from '../helpers/file-import-world.js';
import { ent } from '../helpers/line-stock-fixture.js';
import { prepareLineStockWorld, TAKE } from '../helpers/line-stock-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { formOf, sender } from '../helpers/posted-form.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LONG = { timeout: 1_200_000 };
const entity = (type: string) => `${NS}:entity.custom_${type}`;
const field = (type: string, name: string) =>
  `${NS}:field.custom_${type}_${name}`;
const link = (type: string, name: string) =>
  `${NS}:relation.custom_${type}_${name}`;
const text = { type: 'text' } as const;
const marked = { ...text, required: true, olderRecords: 'newOnly' } as const;
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', ...text, required: true }, ...fields],
});
/** Whatever the way: refused, and by the name or the ID of the box. */
const names = (box: string, id: string) => (error: unknown) => {
  const one = error as Error & {
    code?: string;
    subjectId?: string;
    cause?: Error & { subjectId?: string; code?: string };
  };
  const told = [
    one.code,
    one.message,
    one.subjectId,
    one.cause?.code,
    one.cause?.message,
    one.cause?.subjectId,
  ].join(' ');
  assert.match(told, /MODULE_REQUIRED_FIELD/u, told);
  assert.ok(told.includes(box) || told.includes(id), told);
  return true;
};

test('a form, a file and a button', LONG, async (t) => {
  const paint = link('swatch', 'paint');
  const authored = authoredWith([
    type('Paint', [{ label: 'Shade', ...text }]),
    type('Swatch', [{ label: 'Colour', ...marked }]),
    {
      kind: 'addLink',
      entity: entity('swatch'),
      label: 'Paint',
      target: entity('paint'),
      required: true,
      olderRecords: 'newOnly',
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make a swatch',
      source: entity('paint'),
      target: {
        kind: 'create',
        entity: entity('swatch'),
        backLink: paint,
        header: [
          { from: field('paint', 'name'), to: field('swatch', 'name') },
          { from: field('paint', 'shade'), to: field('swatch', 'colour') },
        ],
        repeat: 'eachPress',
      },
    },
    takesFile(entity('swatch')),
  ]);
  authored.package = baseAuthored().package;
  const release = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  await withShop(async (w) => {
    const { app, invoke, scope } = w.f;
    const count = async () => (await w.live(entity('swatch'))).length;
    const make = async (name: string, shade: string) =>
      (await w.add('custom_paint', { name, shade }, {}, 'manager')).recordId;
    const red = await make('Rust', 'red');
    const bare = await make('Bare', '');
    const add = (values: object, links: object) =>
      w.add('custom_swatch', values, links, 'manager');

    await t.test('sent past the form', async () => {
      await assert.rejects(
        add({ name: 'one' }, { paint: red }),
        names('Colour', field('swatch', 'colour')),
      );
      await assert.rejects(
        add({ name: 'one', colour: 'red' }, {}),
        (error: unknown) => {
          const { code, subjectId } = error as {
            code: string;
            subjectId: string;
          };
          assert.equal(code, 'MODULE_REQUIRED_RELATION_MISSING');
          assert.equal(subjectId, paint);
          return true;
        },
      );
      await add({ name: 'one', colour: 'red' }, { paint: red });
      assert.equal(await count(), 1);
    });
    await t.test('the form a person fills in', async () => {
      const { open, send } = sender(app.baseUrl, {
        cookie: 'northstar-demo-actor=manager',
      });
      const page = `/?surface=${NS}:surface.custom_swatch_form&${['get', 'list']
        .map(
          (how) =>
            `${encodeURIComponent(`${NS}:parameter.custom_swatch_${how}_legal_entity_scope`)}=${scope}`,
        )
        .join('&')}`;
      const shown = await open(page);
      const box = new RegExp(
        `<input[^>]*name="value:${field('swatch', 'colour').replaceAll('.', '\\.')}"[^>]*>`,
        'u',
      ).exec(shown)?.[0];
      assert.match(box ?? 'no box', / required/u, box);
      const answer = await send(formOf(shown, 'surface-record-form'), {
        [`value:${field('swatch', 'name')}`]: 'two',
        [`value:${field('swatch', 'colour')}`]: '',
        [`relation:${paint}`]: red,
      });
      assert.equal(answer.status, 422, said(answer.html));
      assert.match(said(answer.html), /Colour/u);
      assert.equal(await count(), 1);
    });
    await t.test('a file', async () => {
      // One that has no column for it is told so before a row is read.
      const without = await w.press(
        'custom_swatch',
        'check',
        'Name,Paint\r\nthree,Rust\r\n',
      );
      assert.match(said(without.html), /Colour/u);
      assert.doesNotMatch(said(without.html), /1 of 1 rows? (is|are) good/u);
      const { html } = await w.press(
        'custom_swatch',
        'check',
        'Name,Colour,Paint\r\nthree,,Rust\r\nfour,red,Rust\r\n',
      );
      assert.match(said(html), /1 of 2 rows are good/u, said(html));
      assert.equal(await count(), 1);
    });
    await t.test('a button', async () => {
      const press = (from: string) =>
        invoke(
          'custom_paint_swatch_generate',
          { recordId: from, expectedRevision: 1 },
          randomUUID(),
          'manager',
        );
      await assert.rejects(
        press(bare),
        names('Colour', field('swatch', 'colour')),
      );
      assert.equal(await count(), 1);
      await press(red);
      assert.equal(await count(), 2);
    });
  }, release);
});

test('an engine that writes its records itself', LONG, () =>
  withEphemeralPostgres(
    'older-engine',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'older-engine');
      try {
        const { slipEntityId } = deriveLineStockIds(ent('repair_order_lines'));
        const kit = await w.stockItem('KIT-1', '40');
        const order = async (name: string) =>
          (await w.order(name, [{ description: 'Kits', qty: '10', item: kit }]))
            .recordId;
        const take = async (recordId: string) =>
          w.world.invoke(TAKE, { recordId }).then(
            (done) => String(done.outcome),
            (error: Error & { cause?: Error }) =>
              `${error.message} ${error.cause?.message ?? ''}`,
          );
        const [first, second] = [await order('RP-1'), await order('RP-2')];
        assert.equal(await take(first), 'succeeded');
        await w.ship({
          kind: 'addField',
          entity: slipEntityId,
          field: { label: 'Colour', ...marked },
        });
        const told = await take(second);
        assert.match(told, /“Colour” must be filled in on a new record/u);
        assert.equal((await w.slips(second)).length, 0);
        assert.equal((await w.slips(first)).length, 1);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
