// postgres-suite: postgres-655 (estimate 90 s)
/**
 * PARTS-1, slice 2: the engine that drafts a bill stores its rows by itself. A box
 * that the company put on them, and put away again with its part, holds the filler on
 * the bill and on its line; issuing it and paying it leave that as it is. (What was
 * used of a payment is a row that nobody makes by hand: its boxes stay, and the
 * compile says so.) On record types that an owner made in Customize. An invoice from
 * an order: `receivables.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import {
  NOTE,
  NOTE_LINES,
  RECEIPT,
  RECEIPT_ACCOUNT,
  receipt,
} from '../helpers/open-item-fixture.js';
import { fixed, kitePart, without } from '../helpers/parts-away-world.js';

const TYPES = [NOTE, NOTE_LINES, RECEIPT];
const desk = (entity: string) =>
  `${entity.replace(':entity.', ':field.')}_desk`;
const DESKS = kitePart('Desks', {
  boxes: () =>
    TYPES.map((entity) => ({ fieldId: desk(entity), fill: fixed('Front') })),
});

test(
  'a drafted bill and its line hold the filler of a part that is away, and keep it',
  { timeout: 600_000 },
  async () => {
    await withBillingDraftsWorld(
      'parts-away-bills',
      {
        change: (design) => {
          const made = applyCustomizationPatches(
            design,
            TYPES.map((entity) =>
              CustomizationPatchSchema.parse({
                kind: 'addField',
                entity,
                field: { label: 'Desk', type: 'text' },
              }),
            ),
          );
          assert.ok(made.status === 'applied', JSON.stringify(made));
          return without(made.authored, DESKS);
        },
      },
      { daily: '30' },
      async (w) => {
        const desks = async (entity: string) => {
          const { table, column } = w.physical(entity);
          const { rows } = await w.pool.query<{ desk: string | null }>(
            `SELECT ${column(desk(entity))} AS desk FROM ${table} WHERE archived_at IS NULL`,
          );
          return rows.map((one) => one.desk);
        };
        const { customer, hire } = await w.service('Harbour Clinic');
        assert.equal(await w.generate(hire.recordId), 'succeeded');
        const [line] = await w.linesOf(customer);
        assert.ok(line);
        for (const entity of [NOTE, NOTE_LINES])
          assert.deepEqual(await desks(entity), ['Front'], entity);
        assert.equal(await w.issue(line.note, line.amount), 'succeeded');

        const paid = randomUUID();
        const money = line.amount.replace(/\.?0+$/u, '');
        const made = await w.world.invoke('custom_receipt_create', {
          recordId: paid,
          legalEntityId: COMPANY,
          values: {
            [receipt('name')]: 'Bank transfer',
            [receipt('currency')]: 'CAD',
            [receipt('amount')]: money,
          },
          relations: { [RECEIPT_ACCOUNT]: customer },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const issued = await w.world.invoke('custom_receipt_action_issue', {
          recordId: paid,
          expectedRevision: 1,
          arguments: { total: line.amount },
        });
        assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
        const used = await w.world.invoke('custom_receipt_application_create', {
          recordId: paid,
          expectedRevision: issued.readBack!.revision,
          arguments: {
            lines: [
              {
                applicationId: randomUUID(),
                target: line.note,
                amount: line.amount,
              },
            ],
          },
        });
        assert.equal(used.outcome, 'succeeded', JSON.stringify(used));
        for (const entity of TYPES)
          assert.deepEqual(await desks(entity), ['Front'], entity);
      },
    );
  },
);
