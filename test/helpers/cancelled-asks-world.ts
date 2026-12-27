/**
 * CANCELLED-ASKS-1: four kinds of record made with the Builder's own forms: a
 * repair, a hire and a frame to be made ask for parts, a purchase brings them.
 * Each can be dropped (the owner marks that action as cancelling) and taken up
 * again. The names are test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
  draftLinkedDocument,
} from '../../packages/customization/src/index.js';
import type { SemanticOperationResultEnvelope } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { closingOnFailure } from './closing-on-failure.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  changed,
  entity,
  field,
  JOB,
  type Json,
  ns,
  ORDER,
  orderingChange,
  relation,
  withoutOrderingFor,
} from './part-for-record-designs.js';
import { partForRecordStepsOf } from './part-for-record-world.js';

export const HIRE = 'custom_hires';
export const BUILD = 'custom_builds';
export const ASKING = [JOB, HIRE, BUILD] as const;

/** What a page says is still to order, by item. */
export const toOrder = (page: string) =>
  [...page.matchAll(/Sample (\w+): (\d+) EA still to order/gu)].map(
    ([, item, quantity]) => `${quantity!} ${item!}`,
  );
export const CANCELLED =
  'This record is cancelled: nothing more is to be taken for it.';

/** `mark` false: the same design whose owner marks nothing. */
export function cancelledAsksDesign(mark = true): Json {
  let design = withoutOrderingFor();
  for (const [label, linesLabel] of [
    ['Hires', 'Goods'],
    ['Builds', 'Materials'],
  ] as const)
    design = changed(
      design,
      draftLinkedDocument(design, entity('location'), label, 'exactDecimal', {
        linesLabel,
        valueLabel: 'Needed',
        headerReference: { label: 'Customer', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
      }),
    );
  // One change adds the stage and both actions, so it joins the stages whose
  // lines count toward stock by itself: a record can leave it.
  for (const type of [...ASKING, ORDER])
    design = changed(design, {
      kind: 'extendLifecycle',
      entity: entity(type),
      states: [{ label: 'Dropped' }],
      transitions: [
        {
          label: 'Drop',
          from: 'Open',
          to: 'Dropped',
          ...(mark && { cancels: true }),
        },
        { label: 'Take up again', from: 'Dropped', to: 'Open' },
        // An order called back is a draft again, though the owner marks it.
        ...(type === ORDER && mark
          ? [{ label: 'Call back', from: 'Open', to: 'Draft', cancels: true }]
          : []),
      ],
    });
  // The owner names the stages in which a hire's goods are taken, and names
  // the dropped one too: the mark on the action counts for more.
  design = changed(design, {
    kind: 'extendLifecycle',
    entity: entity(HIRE),
    states: [],
    transitions: [],
    stock: {
      lines: relation(`${HIRE}_lines_parent`),
      takeIn: ['Open', 'Dropped'],
    },
  });
  for (const type of ASKING)
    design = changed(design, orderingChange(design, type));
  return design;
}

const plain = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&#x27;|&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');

export async function cancelledAsksWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  design = cancelledAsksDesign(),
) {
  const app = await startComposedApplication({
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
    port: 0,
    compiledApplication: rentalApplication(
      design as never,
      customPermissionBindings(design),
    ),
  });
  return closingOnFailure(
    () => app.close(),
    async () => {
      const w = await partForRecordStepsOf(app.runtime, connection, pool);
      const done = (r: SemanticOperationResultEnvelope) => {
        assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
        return r.readBack!;
      };
      const get = async (path: Record<string, string>) => {
        const url = new URL('/', app.baseUrl);
        for (const [key, value] of Object.entries(path))
          url.searchParams.set(key, value);
        const answer = await fetch(url, w.manager);
        const html = await answer.text();
        assert.equal(answer.status, 200, plain(html).slice(0, 800));
        return html;
      };
      /** A record of `type` with its lines (item, quantity), opened. */
      const make = async (
        type: string,
        name: string,
        parts: readonly (readonly [string, string])[],
        company: string = COMPANY,
      ) => {
        const recordId = randomUUID();
        done(
          await w.world.invoke(`${type}_create`, {
            recordId,
            legalEntityId: company,
            values: { [field(`${type}_name`)]: name },
            relations: {
              [relation(`${type}_customer`)]: w.customer,
              [relation(`${type}_location`)]: w.main,
            },
          }),
        );
        const lines: string[] = [];
        for (const [k, [product, needed]] of parts.entries()) {
          const id = randomUUID();
          lines.push(id);
          done(
            await w.world.invoke(`${type}_lines_create`, {
              recordId: id,
              legalEntityId: company,
              values: {
                [field(`${type}_lines_line_number`)]: String(k + 1),
                [field(`${type}_lines_description`)]: 'Part',
                [field(`${type}_lines_needed`)]: needed,
              },
              relations: {
                [relation(`${type}_lines_parent`)]: recordId,
                [relation(`${type}_lines_product`)]: product,
              },
            }),
          );
        }
        await move(type, recordId, 'open', 1);
        return { recordId, lines };
      };
      const move = async (
        type: string,
        recordId: string,
        action: string,
        revision?: number,
      ) =>
        done(
          await w.world.invoke(`${type}_action_${action}`, {
            recordId,
            expectedRevision:
              revision ?? (await w.world.read(type, recordId)).revision,
          }),
        );
      return {
        ...w,
        make,
        moved: move,
        /** Its page as a person reads it. */
        page: async (
          type: string,
          recordId: string,
          company: string = COMPANY,
        ) =>
          plain(
            await get({
              surface: `${ns}surface.${type}_detail`,
              record: recordId,
              [`${ns}parameter.${type}_get_legal_entity_scope`]: company,
            }),
          ),
        /** Committed and On order of one item on Stock by item. */
        planned: async (itemId: string, company: string = COMPANY) => {
          const html = await get({
            surface: `${ns}surface.item_stock_list`,
            [`${ns}parameter.item_stock_list_legal_entity_scope`]: company,
          });
          const row = new RegExp(
            `data-record-id="${itemId}">([\\s\\S]*?)</tr>`,
            'u',
          ).exec(html)?.[1];
          assert.ok(row, 'the item is not listed');
          return ['Committed', 'On order'].map((label) =>
            plain(
              new RegExp(
                `data-column-label="${label}"[^>]*>([\\s\\S]*?)</td>`,
                'u',
              ).exec(row)?.[1] ?? 'no column',
            ).trim(),
          );
        },
        secondCompany: async () => {
          const recordId = randomUUID();
          done(
            await w.world.invoke('legal_entity_create', {
              recordId,
              relations: {},
              values: {
                [field('legal_entity_name')]: 'Company B',
                [field('legal_entity_code')]: 'ASKSB',
                [field('legal_entity_is_default')]: false,
                [field('legal_entity_status')]:
                  `${ns}option.legal_entity_status_active`,
              },
            }),
          );
          return recordId;
        },
        /** Take, as its button prepares it: 'taken', or the refusal. */
        taking: (type: string, recordId: string) =>
          w
            .press(
              deriveLineStockIds(entity(`${type}_lines`)).takeOperationId,
              { recordId },
            )
            .then(({ outcome }) => outcome, String),
        close: () => app.close(),
      };
    },
  );
}
