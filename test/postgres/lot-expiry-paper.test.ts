// postgres-suite: postgres-635 (estimate 290 s)
/**
 * LOT-EXPIRY-1 on PostgreSQL: a paper prints the day a lot is good to beside
 * the lot, on the lines of the record itself and on the lines of a record that
 * links to it. An item without days, and a company that did not turn them on,
 * print what they did.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import { paperTargets } from '../helpers/linked-paper-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';

const SLIP = 'repair_order_lines_stock_slip';
const applied = applyChain([
  hostChange(),
  lineStockMember({ noun: 'parts' }, {}),
]);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const { authored } = applied;
const lot = fld(`${SLIP}_lines_lot_or_serial`);
const quantity = fld(`${SLIP}_lines_quantity`);
/** What goes to the customer with the goods. */
const delivery = draftDocumentTemplate(paperTargets(authored), {
  kind: 'addDocumentTemplateRevision',
  entity: ent(SLIP),
  templateEdit: {
    label: 'Delivery note',
    documentKind: 'workOrder',
    identityField: fld(`${SLIP}_name`),
    fields: [fld(`${SLIP}_name`)],
    table: {
      relation: rel(`${SLIP}_lines_parent`),
      label: 'Goods',
      columns: [lot, quantity],
    },
    format: { currency: 'CAD' },
  },
});
/** The order, with every slip that was taken for it and its goods. */
const order = draftDocumentTemplate(paperTargets(authored), {
  kind: 'addDocumentTemplateRevision',
  entity: ent('repair_order'),
  templateEdit: {
    label: 'Order sheet',
    documentKind: 'workOrder',
    identityField: fld('repair_order_name'),
    fields: [fld('repair_order_name')],
    linked: {
      relation: rel(`${SLIP}_repair_order`),
      label: 'Taken',
      columns: [fld(`${SLIP}_name`)],
      leaveOutStages: [],
      lines: {
        relation: rel(`${SLIP}_lines_parent`),
        columns: [lot, quantity],
      },
    },
    format: { currency: 'CAD' },
  },
});

test('LOT-EXPIRY-1 paper', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'lot-expiry-paper',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'lot-paper', {
        documents: true,
      });
      try {
        await w.ship({ kind: 'changeSet', patches: [delivery, order] });
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        const owner = await managerIsOwner(w, pool, scope);
        await switchStockTracking(pool, scope, owner, COMPANY);
        const make = itemsOf(w);
        const oil = await make('batch', 'OIL');
        const grease = await make('batch', 'GREASE');
        await comesIn(w.world, oil, w.van, [
          ['O-1', '5'],
          ['O-2', '5'],
        ]);
        await comesIn(w.world, grease, w.van, [['G-1', '5']]);
        const { dailyStock } = w.app.runtime;
        const asOwner = (
          run: (view: never) => Promise<string | null>,
        ): Promise<void> =>
          w.app.runtime.entry
            .run(MANAGER, (view) => run(view as never))
            .then((said) => assert.equal(said, null));

        const job = await w.order('RP-PAPER', [
          { description: 'Oil', qty: '3', item: oil },
          { description: 'Grease', qty: '1', item: grease },
        ]);
        w.succeeded(
          await w.take(job.recordId, {
            recordId: job.recordId,
            quantities: [
              [0, 'O-1', '2'],
              [0, 'O-2', '1'],
              [1, 'G-1', '1'],
            ].map(([line, trackingNumber, taken]) => ({
              lineId: job.lineIds[Number(line)]!,
              quantity: taken,
              trackingNumber,
            })) as unknown as ImmutableJsonValue,
          }),
        );
        const [slip] = await w.slips(job.recordId);
        await w.post(await w.review(slip!.id));
        const paper = async (
          surface: string,
          record: string,
          { templateId }: { templateId: string },
        ) => {
          const url = (more: Record<string, string>) =>
            `${w.app.baseUrl}/documents?${new URLSearchParams({ surface: `${NS}surface.custom_${surface}_detail`, record, company: COMPANY, template: templateId, ...more }).toString()}`;
          const headers = { ...MANAGER.headers, origin: w.app.baseUrl };
          const made = await fetch(
            url({ mode: 'generate', retryKey: randomUUID() }),
            { method: 'POST', headers },
          );
          assert.equal(made.status, 201, await made.clone().text());
          const { versionId, linkId } = (await made.json()) as {
            versionId: string;
            linkId: string;
          };
          const read = await fetch(
            url({ mode: 'download', version: versionId, link: linkId }),
            { headers },
          );
          assert.equal(read.status, 200);
          return documentPdfText(Buffer.from(await read.arrayBuffer()));
        };
        const both = async () => [
          await paper(SLIP, slip!.id, delivery),
          await paper('repair_order', job.recordId, order),
        ];

        await t.test('closed: a lot is printed as it was', async () => {
          for (const text of await both()) {
            for (const one of ['O-1', 'O-2', 'G-1'])
              assert.ok(text.includes(one), text);
            assert.doesNotMatch(text, /use by/u);
          }
        });
        await openDailyStock(pool, scope, ['lotExpiry']);
        await asOwner((view) =>
          dailyStock.setPart(view, {
            company: COMPANY,
            part: 'lotExpiry',
            itemId: oil,
            on: true,
          }),
        );
        await asOwner((view) =>
          dailyStock.setDates(view, COMPANY, [
            { itemId: oil, lot: 'O-1', expires: '2048-01-31' },
          ]),
        );

        await t.test(
          'the day stands beside the lot that has one, on both papers',
          async () => {
            for (const text of await both()) {
              assert.match(
                text.replace(/\s+/gu, ' '),
                /O-1 \(use by Jan(?:uary|\.)? 31, 2048\)/u,
              );
              assert.equal(text.match(/use by/gu)?.length, 1, text);
            }
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
