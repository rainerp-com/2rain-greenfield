/**
 * PROOF-3: SCENARIOS-HIRE.md S40 (two pumps on one order), the days to pay of
 * S5, and the job that follows its order (S19, S25, S27), which batch 274
 * cures: one order whose lines each book a pump. Drafts by the functions of
 * Customize's forms, then the days of the scenarios with their own figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { office } from './customer-terms-world.js';
import { later } from './proof-hire-price.js';
import { refusal } from './proof-hire-stock.js';
import { guard } from './proof-hire-stock-steps.js';
import {
  N,
  entity,
  field,
  relation,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import {
  INVOICE,
  ORDER,
  RULE,
  UNIT,
  UNIT_STEPS,
  price,
  severalUnits,
} from './several-units.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

const COLLECT = 'custom_collections';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const id = (kind: string, local: string) => `${N}${kind}.${local}`;

const terms: Step = {
  name: 'When it is due: the order, then the customer, then 30 days',
  draft: () => ({
    kind: 'declareDueTerms',
    entity: entity(INVOICE),
    companyDays: '30',
    orders: [`${relation(`${UNIT}_parent`)} new`],
  }),
};
const collections: readonly Step[] = [
  {
    name: 'Collections, and the day an order asks for one',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(ORDER),
          field: { label: 'Collect on', type: 'date' },
        },
        {
          kind: 'extendLifecycle',
          entity: entity(ORDER),
          states: [],
          transitions: [
            { label: 'Back to draft', from: 'Agreed', to: 'Draft' },
          ],
          editableIn: ['Agreed'],
        },
        recordType('Collections', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Day', type: 'date' },
        ]),
        link(entity(COLLECT), 'Order', entity(ORDER), false),
        {
          kind: 'declareLifecycle',
          entity: entity(COLLECT),
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Done', role: 'success' },
            { label: 'Not needed' },
          ],
          transitions: [
            { label: 'Collected', from: 'Planned', to: 'Done' },
            {
              label: 'Call off',
              from: 'Planned',
              to: 'Not needed',
              cancels: true,
            },
            { label: 'Plan again', from: 'Not needed', to: 'Planned' },
          ],
        },
      ]),
  },
  {
    name: 'An order makes its collection',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan collection',
      source: entity(ORDER),
      target: {
        kind: 'create',
        entity: entity(COLLECT),
        backLink: relation(`${COLLECT}_order`),
        header: [
          { from: field(`${ORDER}_name`), to: field(`${COLLECT}_name`) },
          { from: field(`${ORDER}_collect_on`), to: field(`${COLLECT}_day`) },
        ],
        repeat: 'once',
      },
    }),
  },
  {
    name: 'The collection follows its order',
    draft: () => ({
      kind: 'declareFollower',
      entity: entity(ORDER),
      madeBy: id('operation', `${ORDER}_collections_generate`),
      dateFrom: field(`${ORDER}_collect_on`),
      dateTo: field(`${COLLECT}_day`),
      stages: [id('state', `${ORDER}_agreed`)],
      follows: [id('state', `${COLLECT}_planned`)],
      callOff: [id('operation', `${COLLECT}_action_call_off`)],
      takeUp: id('operation', `${COLLECT}_action_plan_again`),
    }),
  },
];
export const CURED_STEPS: readonly Step[] = [
  ...UNIT_STEPS,
  price,
  terms,
  ...collections,
  guard(ORDER, 'Close', {
    kind: 'linkedHereIn',
    link: relation(`${COLLECT}_order`),
    states: ['Done', 'Not needed'],
    whenNone: 'allow',
  }),
];

export async function cured(t: TestContext, w: ProofWorld) {
  const s = await severalUnits(w);
  const [p1, p2] = s.pumps as [string, string, string];
  const alder = await w.party('Alder');
  const birk = await w.party('Birk');
  const START = '2027-06-01T09:00';
  const d = (n: number) => later(START, n);
  const gateway = w.world.runtime.operationGateway;
  const issue = async (invoice: string, day: string) => {
    await w.clock(`${day}T12:00`);
    await w.edit(INVOICE, invoice, { document_date: day });
    const { review, confirm } = office(w);
    const read = await review(invoice, INVOICE);
    await confirm(read, INVOICE);
    return (await w.world.read(INVOICE, invoice)).values[
      field(`${INVOICE}_due_date`)
    ];
  };
  const invoiceOf = async (line: string) =>
    (await w.charges(line, INVOICE)).map((c) => c.invoice);
  const amounts = async (line: string) =>
    (await w.charges(line, INVOICE)).map((c) =>
      (Number(c.cents) / 100).toFixed(2),
    );

  /** S40: P-1 out 10 days, P-2 out 4 days, on one order. */
  const twoOut = async (customer: string, name: string) => {
    const one = await s.order(customer, name);
    const [a, b] = [await one.unit(d(0), d(10)), await one.unit(d(0), d(4))];
    if (name === 'S40')
      await w.publish(UNIT, a.line, RULE, {
        day: '90',
        week: '330',
        fourWeek: '840',
      });
    return { one, a, b };
  };
  await t.test(
    'HIRE S40 two pumps on one order: 600.00 + 330.00 on one invoice of 930.00, stock 1/2, 2/1, 3/0',
    async () => {
      const { one, a, b } = await twoOut(alder, 'S40');
      await w.clock(d(-1));
      await one.move('agree');
      for (const [unit, pump] of [
        [a, p1],
        [b, p2],
      ] as const) {
        await unit.move('agree');
        await unit.hold(pump);
        await unit.confirm();
      }
      await w.clock(START);
      await a.out();
      await b.out();
      assert.equal(await s.pieces(), '1/2');
      await w.clock(d(4));
      await b.back();
      assert.equal(await s.pieces(), '2/1');
      // Closed while P-1 is out?
      const closing = await refusal(one.move('close'));
      assert.match(closing, /open booking|still out|in use/iu, closing);
      await w.clock(d(10));
      await a.back();
      assert.equal(await s.pieces(), '3/0');
      for (const press of ['once', 'twice']) {
        assert.equal(await w.generate(ORDER, one.id), 'succeeded', press);
        assert.deepEqual(
          [await amounts(a.line), await amounts(b.line)],
          [['600.00'], ['330.00']],
          press,
        );
      }
      const [first, ...more] = new Set([
        ...(await invoiceOf(a.line)),
        ...(await invoiceOf(b.line)),
      ]);
      assert.equal(more.length, 0, 'two invoices');
      // S5: Alder has 30 days: the company's own.
      assert.equal(await issue(first!, '2027-07-01'), '2027-07-31');
      assert.equal(
        Number(
          (await w.world.read(INVOICE, first!)).values[
            field(`${INVOICE}_total`)
          ],
        ).toFixed(2),
        '930.00',
      );
      // Undo: void, and both lines are billed again, once each.
      assert.equal(await w.voided(INVOICE, first!), 'succeeded');
      assert.equal(await w.generate(ORDER, one.id), 'succeeded');
      assert.deepEqual(
        [await amounts(a.line), await amounts(b.line)],
        [['600.00'], ['330.00']],
      );
    },
  );
  await t.test(
    'HIRE S5 the days to pay follow the customer: 14 days, 1 July is due 15 July',
    async () => {
      await w.press('party_update', {
        recordId: birk,
        expectedRevision: await w.revision('party', birk),
        patch: { [field('custom_party_days_to_pay')]: '14' },
      } as Json);
      const base = later(START, 30);
      const one = await s.order(birk, 'S5');
      const a = await one.unit(base, later(base, 3));
      await w.clock(later(base, -1));
      await one.move('agree');
      await a.move('agree');
      await a.hold(p1);
      await a.confirm();
      await w.clock(base);
      await a.out();
      await w.clock(later(base, 3));
      await a.back();
      assert.equal(await w.generate(ORDER, one.id), 'succeeded');
      const [invoice] = await invoiceOf(a.line);
      assert.equal(await issue(invoice!, '2027-07-05'), '2027-07-19');
    },
  );

  /** A press whose record has a follower: read, then the yes to that. */
  const agreed = async (operation: string, input: Json) =>
    w.app.runtime.entry.run(MANAGER, async (view) => {
      const operationId = id('operation', operation);
      const ui = (yes?: string) =>
        w.app.runtime.operationMediation.issueInvocation(
          view,
          'UI',
          COMPANY,
          undefined,
          yes,
        );
      const { operations } = view.projections.operation.payload as unknown as {
        operations: { operationId: string; confirmation: string }[];
      };
      const asks =
        operations.find((one) => one.operationId === operationId)
          ?.confirmation === 'humanRequired';
      const request = {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input as never,
        confirmationGrant: asks
          ? w.app.runtime.operationMediation.issueOrdinaryGrant(
              view,
              operationId,
              input as never,
            )
          : null,
      };
      const asked = await gateway.previewFollows(
        view,
        { ...request, idempotencyKey: randomUUID() },
        ui(),
      );
      const done = await gateway.invoke(
        view,
        { ...request, idempotencyKey: randomUUID() },
        ui(asked?.digest),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return asked?.sentences ?? [];
    });
  const collectionsOf = async (order: string) =>
    (await w.world.list(`${N}query.${COLLECT}_list`))
      .filter(({ values }) => values[field(`${COLLECT}_name`)] === order)
      .map(
        ({ values }) =>
          `${String(values[`${N}derived_state_field.machine.${COLLECT}`]).split(`state.${COLLECT}_`)[1]!} ${String(values[field(`${COLLECT}_day`)])}`,
      );
  await t.test(
    'HIRE S19, S25 the collection is made, moved and called off with its order, once',
    async () => {
      const one = await s.order(alder, 'Follows');
      const on = (args: Json = {}) =>
        w.onRecord(ORDER, one.id).then((r) => ({ ...r, ...args }));
      await w.edit(ORDER, one.id, { collect_on: '2027-08-08' });
      assert.deepEqual(await collectionsOf('Follows'), []);
      const made = await agreed(`${ORDER}_action_agree`, await on());
      assert.ok(made.length, 'nothing was read before the yes');
      assert.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-08']);
      await agreed(
        `${ORDER}_update`,
        await on({ patch: { [field(`${ORDER}_collect_on`)]: '2027-08-10' } }),
      );
      assert.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-10']);
      await agreed(`${ORDER}_action_back_to_draft`, await on());
      assert.deepEqual(await collectionsOf('Follows'), [
        'not_needed 2027-08-10',
      ]);
      // Undo: agreed again, the same one is taken up, never a second.
      await agreed(`${ORDER}_action_agree`, await on());
      assert.deepEqual(await collectionsOf('Follows'), ['planned 2027-08-10']);
    },
  );
}
