// postgres-suite: postgres-862 (estimate 300 s)
/**
 * SETS-1 on PostgreSQL, in a workshop with stock in its books: 5 sets of a
 * frame at 20.00 and 2 wheels at 5.00, sold for one price. The books are those
 * of the parts sold one by one; their cost stands on the line that was sold, to
 * the cent, also when a wheel comes back. How many sets are sold is worked out
 * from the order.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftDocumentTemplate } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { declareCostPlanChoice } from '../helpers/parts-by-section-choice.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { paperTargets } from '../helpers/paper-names-design.js';
import { BUILD_STEPS, JOB, PART, TYPES } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';
import { entity, field, relation } from '../helpers/proof-names.js';
import { rowsOfSource } from '../helpers/sets-world.js';
import { listChange, structureMember } from '../helpers/structure-fixture.js';
import { link, set, type Step } from '../helpers/three-in-one-setup.js';

const PRICE = `${JOB}_prices`;
const QUIB = 'custom_quib';
/** The charge of a part may stay empty: nobody types the parts of a set. */
const mayStayEmpty = (draft: unknown) =>
  JSON.parse(
    JSON.stringify(draft, (_, value: Record<string, unknown> | null) =>
      value?.label === 'Charge' ? { ...value, required: false } : value,
    ),
  ) as ReturnType<Step['draft']>;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const S = 'northstar.stock:';
/** What sold sets cost, as a report over the company's own columns. */
const REPORT = `${S}source.set_costs`;
const STEPS: readonly Step[] = [
  ...BUILD_STEPS.map((step) =>
    step.name === 'Work orders'
      ? {
          ...step,
          draft: (authored: Parameters<Step['draft']>[0]) =>
            mayStayEmpty(step.draft(authored)),
        }
      : step,
  ),
  {
    name: 'Parts lists, and a price that names one',
    draft: () =>
      set([
        ...listChange({ label: 'Quib' }).patches,
        structureMember({}, { label: 'Quib' }),
        link(entity(PRICE), 'Quib', entity(QUIB), false),
        ...(['Each time', 'Sets'] as const).map((label) => ({
          kind: 'addField',
          entity: entity(PRICE),
          field: { label, type: 'decimal', scale: 2 },
        })),
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'Times', type: 'decimal', scale: 2 },
        },
      ]),
  },
  {
    name: 'How many sets a price stands for, from the order',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(PRICE),
      value: {
        kind: 'derived',
        fieldId: field(`${PRICE}_sets`),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: field(`${PRICE}_each_time`) },
          right: {
            kind: 'path',
            relationIds: [relation(`${PRICE}_parent`)],
            fieldId: field(`${JOB}_times`),
          },
        },
      },
    }),
  },
  {
    name: 'A price can stand for a set',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      stock: {
        lines: relation(`${PART}_parent`),
        sets: {
          thing: relation(`${PRICE}_quib`),
          quantity: field(`${PRICE}_sets`),
          amount: field(`${PRICE}_agreed`),
        },
      },
    }),
  },
  {
    name: 'The parts of a line count for the price they are a part of',
    draft: (authored) => declareCostPlanChoice(authored, entity(JOB)),
  },
  // The bill keeps the one line; the paper that goes with the goods is the
  // company's own, and lists the parts.
  {
    name: 'A packing paper that shows the parts',
    draft: (authored) =>
      draftDocumentTemplate(paperTargets(authored), {
        kind: 'addDocumentTemplateRevision',
        entity: entity(JOB),
        templateEdit: {
          label: 'Packing paper',
          documentKind: 'workOrder',
          identityField: field(`${JOB}_name`),
          heading: 'What is in the box',
          fields: [field(`${JOB}_name`)],
          table: {
            relation: relation(`${PART}_parent`),
            columns: [field(`${PART}_description`), field(`${PART}_needed`)],
          },
        },
      }),
  },
  {
    name: 'A list of the margin',
    draft: () => ({
      kind: 'saveListView',
      surface: REPORT,
      listLabel: 'Margin of sets',
      label: 'All',
      columns: [
        'line_name',
        'for_name',
        'currency',
        'sold_for',
        'sold_in',
        'parts_cost',
        'sold_margin',
      ].map((column) => `${S}column.${column}`),
      sort: [],
      filters: [],
    }),
  },
];

test('SETS-1: what a set cost stands on its line, and the books agree', (t) =>
  withMakeWorld(
    'line-stock-sets-books',
    STEPS,
    async (company) => {
      const w = await workshop(company);
      await w.enableAll();
      const frame = await w.item('FRAME');
      // Always on the list of what to buy.
      const wheel = await w.item('WHEEL', {
        reorder_rule: 'northstar.app:option.item_reorder_rule_manual',
        reorder_point: '1000',
      });
      await (
        await w.buy([
          [frame, '10', '20'],
          [wheel, '30', '5'],
        ])
      ).receive();
      const quib = await w.create(QUIB, { name: 'Cart' });
      for (const [n, item, qty] of [
        ['1', frame, '1'],
        ['2', wheel, '2'],
      ] as const)
        await w.create(
          `${QUIB}_lines`,
          { line_number: n, qty },
          { parent: quib, item },
        );
      const job = await w.job('W-1', [], { times: '1' }, {}, false);
      const price = await w.create(
        PRICE,
        { line_number: '1', section: 'Carts', agreed: '500', each_time: '1' },
        { parent: job.id, quib },
      );
      const costs = async () => {
        const { partsFor } = await w.world.read(JOB, job.id);
        assert.ok(partsFor?.status === 'available', JSON.stringify(partsFor));
        return partsFor.parts.map(({ record, amount }) => [record, amount]);
      };
      const margins = async () =>
        (await rowsOfSource(company.app.runtime, REPORT)).map((values) =>
          ['line_name', 'sold_for', 'parts_cost', 'sold_margin'].map((name) =>
            String(values[`${S}column.${name}`]),
          ),
        );
      let slip = '';

      await t.test(
        'worked out from the order, the parts follow it',
        async () => {
          const now = async () => {
            const rows = await w.world.list(
              `northstar.app:query.${PART}_list`,
              {
                parentScope: {
                  recordId: job.id,
                  relationId: relation(`${PART}_parent`),
                },
              },
            );
            return rows
              .map(({ values }) => Number(values[field(`${PART}_needed`)]))
              .sort((a, b) => a - b);
          };
          assert.deepEqual(await now(), [1, 2]);
          const done = await w.world.invoke(`${JOB}_update`, {
            recordId: job.id,
            expectedRevision: await company.revision(JOB, job.id),
            patch: { [field(`${JOB}_times`)]: '5' },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.deepEqual(await now(), [5, 10]);
        },
      );

      /** What the list of what to buy says is promised of an item. */
      const promised = async (item: string) => {
        const url = new URL('/', company.app.baseUrl);
        const surface = 'item_buying_list';
        url.searchParams.set('surface', `northstar.app:surface.${surface}`);
        url.searchParams.set(
          `northstar.app:parameter.${surface}_legal_entity_scope`,
          COMPANY,
        );
        const html = await (await fetch(url, MANAGER)).text();
        const row = html
          .split(`data-record-id="${item}"`)[1]
          ?.split('</tr>')[0];
        return /data-column-label="Committed"[^>]*>\s*(?:<[^>]+>)*\s*([\d.,]+)/u.exec(
          row ?? '',
        )?.[1];
      };

      await t.test('5 frames and 10 wheels: 150.00, on the line', async () => {
        const before = Number(await promised(wheel));
        await company.move(JOB, job.id, 'open');
        // Each wheel once, for the part and not again for the price.
        assert.equal(Number(await promised(wheel)) - before, 10);
        const gained = await w.since();
        slip = await w.take(job.id);
        assert.match(await refused(w.take(job.id)), /left to take/u);
        assert.deepEqual(
          [await w.shelf(frame), await w.shelf(wheel)],
          ['5 / 100.00', '20 / 100.00'],
        );
        assert.deepEqual(await costs(), [[price, '150.00']]);
        assert.deepEqual(await margins(), [
          ['W-1, line 1', '500.00', '150.00', '350.00'],
        ]);
        const books = Object.values(await gained());
        assert.deepEqual(books.sort(), ['-150.00', '150.00']);
      });

      await t.test('a wheel comes back: 145.00', async () => {
        const gained = await w.since();
        await w.putBack(slip, ['0', '1']);
        assert.deepEqual(await costs(), [[price, '145.00']]);
        assert.deepEqual(await margins(), [
          ['W-1, line 1', '500.00', '145.00', '355.00'],
        ]);
        assert.deepEqual(Object.values(await gained()).sort(), [
          '-5.00',
          '5.00',
        ]);
        assert.equal(await w.shelf(wheel), '21 / 105.00');
        const page = await w.page(JOB, job.id);
        assert.match(page, /CAD 145\.00/u);
      });

      await t.test('the bill has one line, at the one price', async () => {
        const { documentId } = (
          await w.press(`${JOB}_customer_invoices_generate`, {
            ...(await w.onRecord(JOB, job.id)),
            shares: [{ lineId: price, upTo: '100' }],
          })
        ).capabilityResult as { documentId: string };
        const lines = await w.world.list(
          `northstar.app:query.${TYPES.invoice}_lines_list`,
          {
            parentScope: {
              recordId: documentId,
              relationId: relation(`${TYPES.invoice}_lines_parent`),
            },
          },
        );
        assert.deepEqual(
          lines.map(({ values }) =>
            Number(values[field(`${TYPES.invoice}_lines_amount`)]),
          ),
          [500],
        );
      });

      await t.test(
        'the packing paper lists the parts, and says no price',
        async () => {
          const url = new URL('/documents', company.app.baseUrl);
          url.search = new URLSearchParams({
            surface: `northstar.app:surface.${JOB}_detail`,
            record: job.id,
            company: COMPANY,
            template: 'northstar.app:template.custom_packing_paper',
            mode: 'generate',
            retryKey: randomUUID(),
          }).toString();
          const made = await fetch(url, {
            method: 'POST',
            headers: { ...MANAGER.headers, origin: company.app.baseUrl },
          });
          assert.ok(made.status < 400, await made.text());
          const {
            rows: [paper],
          } = await company.pool.query<{ bytes: Buffer }>(
            `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
             USING (tenant_id,environment_id,owner_scope,digest) WHERE v.record_id=$1`,
            [job.id],
          );
          const words = documentPdfText(paper!.bytes);
          assert.match(words, /Sample FRAME\s+5/u);
          assert.match(words, /Sample WHEEL\s+10/u);
          assert.doesNotMatch(words, /500/u);
        },
      );

      await t.test(
        'a move that holds names a part followed by its lot, as for any goods',
        async () => {
          const rim = await w.item('RIM', {
            tracking: 'northstar.app:option.item_tracking_batch',
          });
          const other = await w.create(QUIB, { name: 'Barrow' });
          await w.create(
            `${QUIB}_lines`,
            { line_number: '1', qty: '2' },
            { parent: other, item: rim },
          );
          const next = await w.job('W-2', [], { times: '1' }, {}, false);
          await w.create(
            PRICE,
            {
              line_number: '1',
              section: 'Barrows',
              agreed: '90',
              each_time: '1',
            },
            { parent: next.id, quib: other },
          );
          assert.match(
            await refused(company.move(JOB, next.id, 'open')),
            /RIM[^ ]* is followed by lot or serial number/u,
          );
        },
      );
    },
    undefined,
    true,
  ));
