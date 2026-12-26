// postgres-suite: postgres-596 (estimate 200 s)
/**
 * START-UNDO-1 beside stock and bills: an action that makes a follow-up and a
 * slip is undone with both; a slip that was taken, or an order on a draft bill
 * of 1,500.00, refuses the whole.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { draftPressUndo } from '../../packages/customization/src/press-undo-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';
import { ent, fld, op, rel } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Json = Record<string, unknown>;
const ORDER = ent('repair_order');
const b = DOCGEN_BILL;
const f = b.field;
const USED = op('repair_order_action_parts_used');
const UNDO_USED = op(
  'repair_order_undo_repair_order_action_parts_used_generate',
);
const UNDO_DEAL = op('deal_undo_deal_work_order_generate_generate');

const button = (label: string, source: string, target: Json): Json => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source,
  target,
});
const types = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Follow up',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  { kind: 'addLink', entity: ent('follow_up'), label: 'Job', target: ORDER },
  {
    kind: 'declareLifecycle',
    entity: ent('follow_up'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
    transitions: [
      { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
    ],
  },
  // What follows a follow-up, as the check of a delivery does.
  {
    kind: 'addRecordType',
    label: 'Check',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'addLink',
    entity: ent('check'),
    label: 'Follow up',
    target: ent('follow_up'),
  },
  {
    kind: 'declareLifecycle',
    entity: ent('check'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
    transitions: [
      { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
    ],
  },
  ...(docgenBillTypes().patches as Json[]).map((patch) =>
    patch.kind === 'declareLifecycle' && patch.entity === b.order
      ? {
          ...patch,
          states: (patch.states as Json[]).map((state) =>
            state.label === 'Cancelled' ? { ...state, role: 'blocked' } : state,
          ),
          transitions: [
            ...(patch.transitions as Json[]),
            { label: 'Call off', from: 'Open', to: 'Cancelled', cancels: true },
          ],
        }
      : patch,
  ),
  {
    kind: 'addRecordType',
    label: 'Deal',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: ent('deal'),
    label: 'Client',
    target: b.client,
    required: true,
  },
  {
    kind: 'addLineTable',
    entity: ent('deal'),
    label: 'Lines',
    fields: [
      { label: 'Part', type: 'text' },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  },
  { kind: 'addLink', entity: b.order, label: 'Deal', target: ent('deal') },
];
const buttons = (): Json[] => {
  const bill = billWorkOrder();
  const target = bill.target as Json;
  const { role, taxCode, ...lines } = target.lines as Json;
  void role;
  void taxCode;
  return [
    button('Make follow up', ORDER, {
      kind: 'create',
      entity: ent('follow_up'),
      backLink: rel('follow_up_job'),
      header: [{ from: fld('repair_order_name'), to: fld('follow_up_name') }],
      repeat: 'eachPress',
    }),
    button('Make check', ent('follow_up'), {
      kind: 'create',
      entity: ent('check'),
      backLink: rel('check_follow_up'),
      header: [{ from: fld('follow_up_name'), to: fld('check_name') }],
      repeat: 'once',
    }),
    {
      kind: 'declareFollower',
      entity: ent('follow_up'),
      madeBy: op('follow_up_check_generate'),
      stages: [`${ent('follow_up').replace(':entity.', ':state.')}_open`],
      callOff: [op('check_action_drop')],
    },
    button('Make work order', ent('deal'), {
      kind: 'create',
      entity: b.order,
      backLink: rel('work_order_deal'),
      header: [
        { from: fld('deal_name'), to: f('work_order_name') },
        { from: fld('deal_currency'), to: f('work_order_currency') },
        { from: rel('deal_client'), to: b.orderClient },
      ],
      lines: {
        from: rel('deal_lines_parent'),
        to: b.orderLinesParent,
        map: [
          { from: fld('deal_lines_part'), to: f('work_order_lines_part') },
          { from: fld('deal_lines_amount'), to: f('work_order_lines_amount') },
        ],
      },
      repeat: 'once',
    }),
    { ...bill, target: { ...target, lines, earned: { kind: 'pressDay' } } },
  ];
};
const steps = (): Json[] => [
  ...[
    'repair_order_follow_up_generate',
    'repair_order_lines_stock_draft_take',
  ].map((press) => ({
    kind: 'addLinkedStep',
    entity: ORDER,
    action: 'Parts used',
    operation: op(press),
  })),
];
test('with a slip, and with a draft bill', (t) =>
  withEphemeralPostgres(
    'start-undo-stock',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'start-undo-stock',
      );
      try {
        for (const patches of [types(), buttons(), steps()])
          await w.ship({ kind: 'changeSet', patches });
        // The undo buttons are the ones the form of Customize offers.
        const offered = (await w.opened.service.targets()).pressUndos ?? [];
        const patches = [
          [USED, 'Undo parts used'],
          [op('deal_work_order_generate'), 'Undo this start'],
        ].map(([press, label]) => draftPressUndo(offered, label!, { press }));
        await w.ship({ kind: 'changeSet', patches });
        await w.reloadPlan();
        const { runtime } = w.app;
        const gateway: SemanticOperationGateway = runtime.operationGateway;
        const run = <T>(
          body: (view: Parameters<typeof gateway.invoke>[0]) => Promise<T>,
        ) => runtime.entry.run(MANAGER, body);
        const invoke = (
          operationId: string,
          input: Record<string, ImmutableJsonValue>,
          grant?: string,
        ) =>
          run((view) =>
            gateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant:
                  grant ??
                  runtime.operationMediation.issueOrdinaryGrant(
                    view,
                    operationId,
                    input,
                  ),
              },
              runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
            ),
          );
        /** Reviewed, read with what follows it, and confirmed, as its page does. */
        const press = (recordId: string) =>
          run(async (view) => {
            const ui = (follows?: string) =>
              runtime.operationMediation.issueInvocation(
                view,
                'UI',
                COMPANY,
                undefined,
                follows,
              );
            const prepared = await gateway.prepareMoveReview(
              view,
              ui(),
              USED,
              recordId,
              COMPANY,
            );
            assert.ok(prepared.grant, JSON.stringify(prepared.review));
            const request = () => ({
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: USED,
              input: prepared.input!,
              confirmationGrant: prepared.grant!,
              idempotencyKey: randomUUID(),
            });
            const asked = await gateway.previewFollows(view, request(), ui());
            return gateway.invoke(view, request(), ui(asked?.digest));
          });
        const undo = async (local: string, recordId: string, by: string) => {
          const expectedRevision = (await w.world.read(local, recordId))
            .revision;
          const shown = await run((view) =>
            gateway.previewTaskStep(view, by, {
              recordId,
              expectedRevision,
              company: COMPANY,
            }),
          );
          if (shown?.kind !== 'preview') return shown?.message ?? 'null';
          return invoke(by, {
            recordId,
            expectedRevision,
            arguments: { reason: 'too early' },
            read: String(shown.carries?.read),
          }).then(
            (done) =>
              (done.capabilityResult as { notes: string[] }).notes.join(),
            (error: Error & { cause?: Error }) =>
              error.cause?.message ?? error.message,
          );
        };
        const stage = async (local: string, recordId: string) =>
          String(
            (await w.world.read(local, recordId)).values[
              `northstar.app:derived_state_field.machine.${local}`
            ],
          ).slice(`northstar.app:state.${local}_`.length);
        const slips = async (recordId: string) =>
          (
            await pool.query<{ id: string; state: string }>(
              `SELECT record_id::text AS id, ${w.column(ent('repair_order_lines_stock_slip'), 'northstar.app:derived_state_field.machine.custom_repair_order_lines_stock_slip')}::text AS state
                 FROM ${w.table(ent('repair_order_lines_stock_slip'))}
                WHERE ${w.relation(rel('repair_order_lines_stock_slip_repair_order'))}=$1 ORDER BY 2`,
              [recordId],
            )
          ).rows.map(({ id, state }) => ({
            id,
            state: state.split('_slip_')[1],
          }));

        const byHand = async (type: string, id: string, action: string) =>
          w.world.invoke(`custom_${type}_action_${action}`, {
            recordId: id,
            expectedRevision: (await w.world.read(`custom_${type}`, id))
              .revision,
          });
        const SLIP = 'repair_order_lines_stock_slip';
        const linked = async (type: string, by: string, to: string) =>
          (
            await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${w.table(ent(type))}
                WHERE ${w.relation(rel(`${type}_${by}`))}=$1 ORDER BY 1`,
              [to],
            )
          ).rows.map(({ id }) => id);

        await t.test(
          'a follow-up and a waiting slip go back with the stage',
          async () => {
            const { recordId } = await w.order('R1', [
              { description: 'belt', qty: '2', item: w.item },
            ]);
            await press(recordId);
            assert.deepEqual(
              (await slips(recordId)).map((s) => s.state),
              ['ready'],
            );
            assert.equal(
              await undo('custom_repair_order', recordId, UNDO_USED),
              'Undone: 3 records are called off.',
            );
            assert.equal(await stage('custom_repair_order', recordId), 'open');
            assert.deepEqual(
              (await slips(recordId)).map((s) => s.state),
              ['discarded'],
            );
            await press(recordId);
            assert.deepEqual(
              (await slips(recordId)).map((s) => s.state),
              ['discarded', 'ready'],
            );
            // Two parts leave the shelf: from now on nothing is undone.
            const waiting = (await slips(recordId)).find(
              (s) => s.state === 'ready',
            )!;
            await w.post(await w.review(waiting.id));
            assert.match(
              await undo('custom_repair_order', recordId, UNDO_USED),
              /something has happened with what this press made, so none of it is taken back/u,
              'parts that were taken stayed taken under a press that was undone',
            );
            assert.equal(
              await stage('custom_repair_order', recordId),
              'parts_used',
            );
          },
        );
        await t.test(
          'a check that another press made still stops it',
          async () => {
            const { recordId } = await w.order('R2', [
              { description: 'belt', qty: '1', item: w.item },
            ]);
            await press(recordId);
            const [slip] = await slips(recordId);
            const [follow] = await linked('follow_up', 'job', recordId);
            const [check] = await linked('check', 'follow_up', follow!);
            await byHand(SLIP, slip!.id, 'discard');
            await byHand('check', check!, 'drop');
            // Another press makes a check again: that one still stands.
            await w.world.invoke('custom_follow_up_check_generate', {
              recordId: follow!,
              expectedRevision: (
                await w.world.read('custom_follow_up', follow!)
              ).revision,
            });
            assert.match(
              await undo('custom_repair_order', recordId, UNDO_USED),
              /none of it is taken back\. Follow up “R2” had a record made from it, is named by Check “R2”/u,
              'a check that another press made was left behind',
            );
            const later = (await linked('check', 'follow_up', follow!)).find(
              (id) => id !== check,
            )!;
            await byHand('check', later, 'drop');
            assert.match(
              await undo('custom_repair_order', recordId, UNDO_USED),
              /had a record made from it|is named by Check/u,
              'a record of another press, dropped or not, counts',
            );
          },
        );
        await t.test(
          'the rest is undone, and the list says what was called off before',
          async () => {
            const { recordId } = await w.order('R3', [
              { description: 'belt', qty: '1', item: w.item },
            ]);
            await press(recordId);
            const [slip] = await slips(recordId);
            const [follow] = await linked('follow_up', 'job', recordId);
            const [check] = await linked('check', 'follow_up', follow!);
            await byHand(SLIP, slip!.id, 'discard');
            await byHand('check', check!, 'drop');
            const shown = await run(async (view) =>
              gateway.previewTaskStep(view, UNDO_USED, {
                recordId,
                expectedRevision: (
                  await w.world.read('custom_repair_order', recordId)
                ).revision,
                company: COMPANY,
              }),
            );
            assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
            assert.equal(
              JSON.stringify(shown).split('is called off already').length - 1,
              2,
            );
            assert.equal(
              await undo('custom_repair_order', recordId, UNDO_USED),
              'Undone: 1 record is called off.',
            );
            assert.equal(await stage('custom_repair_order', recordId), 'open');
            assert.equal(await stage('custom_follow_up', follow!), 'dropped');
            await press(recordId);
            const [again] = (await slips(recordId)).filter(
              (one) => one.state === 'ready',
            );
            assert.ok(again, 'the start did not work again');
            // All of it called off by hand: nothing is left to undo.
            const now = (await linked('follow_up', 'job', recordId)).find(
              (id) => id !== follow,
            )!;
            const [its] = await linked('check', 'follow_up', now);
            await byHand(SLIP, again.id, 'discard');
            await byHand('check', its!, 'drop');
            await byHand('follow_up', now, 'drop');
            assert.match(
              await undo('custom_repair_order', recordId, UNDO_USED),
              /nothing that “Parts used” made for this record still stands/u,
            );
          },
        );
        await t.test(
          'an order on a draft bill of 1,500.00 is not called off',
          async () => {
            const client = randomUUID();
            await w.world.invoke('custom_client_create', {
              recordId: client,
              relations: {},
              values: { [f('client_name')]: 'Acme' },
            });
            const deal = randomUUID();
            await w.world.invoke('custom_deal_create', {
              recordId: deal,
              legalEntityId: COMPANY,
              values: {
                [fld('deal_name')]: 'D1',
                [fld('deal_currency')]: 'CAD',
              },
              relations: { [rel('deal_client')]: client },
            });
            await w.world.invoke('custom_deal_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [fld('deal_lines_line_number')]: '1',
                [fld('deal_lines_part')]: 'North',
                [fld('deal_lines_amount')]: '1500',
              },
              relations: { [rel('deal_lines_parent')]: deal },
            });
            const make = async () =>
              w.world.invoke('custom_deal_work_order_generate', {
                recordId: deal,
                expectedRevision: (await w.world.read('custom_deal', deal))
                  .revision,
              });
            await make();
            assert.equal(
              await undo('custom_deal', deal, UNDO_DEAL),
              'Undone: 1 record is called off.',
            );
            await make();
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${w.table(b.order)}
              WHERE ${w.relation(rel('work_order_deal'))}=$1
                AND ${w.column(b.order, 'northstar.app:derived_state_field.machine.custom_work_order')}::text LIKE '%_open'`,
              [deal],
            );
            assert.equal(rows.length, 1);
            await w.world.invoke('custom_work_order_invoice_generate', {
              recordId: rows[0]!.id,
              expectedRevision: (
                await w.world.read('custom_work_order', rows[0]!.id)
              ).revision,
            });
            assert.equal(
              await undo('custom_deal', deal, UNDO_DEAL),
              'Undo this start: something has happened with what this press made, so none of it is taken back. Work order “D1” is on a bill or a draft of one.',
              'an order was called off while a draft bill still charges it',
            );
            assert.equal(await stage('custom_work_order', rows[0]!.id), 'open');
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
