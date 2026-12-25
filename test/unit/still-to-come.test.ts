/**
 * TAKEN-LINE-1 (d): the question at Close about what is still on order: what it
 * offers, what it says when an order's stage or the person's rights do not
 * allow it, and that only what was read is taken off.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderStillToCome } from '../../apps/web/src/component-registry.js';
import {
  STILL_TO_COME,
  STILL_TO_COME_SEEN,
  stillToComeQuestion,
  takeOffOrders,
} from '../../apps/web/src/still-to-come.js';
import { endsOrderedFor } from '../../packages/canonical-model/src/line-stock.js';
import type { OrderedAtEnd } from '../../packages/canonical-model/src/ordered-for.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { projectionPayload } from '../compiler/helpers.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';

const authored = withOrderingFor();
const catalogOf = (app: typeof authored) =>
  projectionPayload<StorageTargetPayloadV1>(
    parseCompiledApplication(
      rentalApplication(app as never, customPermissionBindings(app)),
    ).application.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
const view = {
  projections: {
    operation: {
      payload: catalogOf(authored),
    },
  },
} as never;
const LINES = entity(`${ORDER}_lines`);
const QUANTITY = field(`${ORDER}_lines_requested`);

type Line = OrderedAtEnd['lines'][number];
const line = (more: Partial<Line> = {}): Line => ({
  lineNumber: 1,
  item: 'Seal',
  unit: 'EA',
  order: 'PO-1',
  orderId: 'o1',
  orderLineId: 'l1',
  orderLineNumber: 2,
  ordered: '5',
  received: '3',
  receipted: true,
  coming: '2',
  revision: 4,
  closedTo: null,
  ...more,
});
/** The gateways of a person, with what each write was. */
const person = (lines: readonly Line[], may = true, typedMoney = false) => {
  const writes: unknown[] = [];
  return {
    writes,
    gateways: {
      orderedFor: {
        endsWith: () =>
          Promise.resolve(
            lines.length
              ? { lineEntityId: LINES, quantity: QUANTITY, typedMoney, lines }
              : null,
          ),
      },
      operationGateway: {
        previewTaskEligibility: () =>
          Promise.resolve(may ? 'eligible' : 'ineligible'),
        invoke: (
          _: unknown,
          { operationId, input }: Record<string, unknown>,
        ) => {
          writes.push([operationId, input]);
          return Promise.resolve({ outcome: 'succeeded' });
        },
      },
      operationMediation: {
        issueInvocation: () => ({}),
        issueOrdinaryGrant: () => 'grant',
      },
    } as never,
  };
};
const move = { operationId: 'close', recordId: 'r', company: 'c' };
const off = (seen: string) => ({
  [STILL_TO_COME]: 'off',
  [STILL_TO_COME_SEEN]: seen,
});

test('the question keeps what comes unless the person says otherwise', async () => {
  const question = await stillToComeQuestion(
    view,
    person([
      line(),
      line({
        orderLineId: 'l2',
        order: 'PO-2',
        received: '0',
        receipted: false,
      }),
    ]).gateways,
    move,
  );
  assert.equal(
    question?.choice?.off,
    'Take it off the order: PO-1, line 2 goes from 5 EA to 3 EA; PO-2, line 2 is removed.',
  );
  assert.equal(
    question.choice.typed,
    'A bill already made for the order is not changed: check it there.',
  );
  assert.match(
    renderStillToCome(question),
    /value="keep" checked>.*value="off"> Take it off/u,
  );
  assert.equal(renderStillToCome(null), '');
  assert.equal(
    await stillToComeQuestion(view, person([]).gateways, move),
    null,
  );
});

test('money that is typed on the order line is named', async () => {
  const question = await stillToComeQuestion(
    view,
    person([line()], true, true).gateways,
    move,
  );
  assert.match(question?.choice?.typed ?? '', /stays as it is/u);
});

test('an order that cannot be changed says why and offers nothing', async () => {
  const sent = line({ closedTo: { state: 'Sent', actions: ['Change again'] } });
  const closed = await stillToComeQuestion(view, person([sent]).gateways, move);
  assert.deepEqual(closed, {
    choice: null,
    stays: [
      'PO-1, line 2 stays on the order: the order is Sent, and its lines cannot be changed there. “Change again” on the order opens them.',
    ],
  });
  assert.doesNotMatch(renderStillToCome(closed), /<input/u);
  // 3 came and 3 went back: its receipt stands, so it is not removed.
  const back = await stillToComeQuestion(
    view,
    person([line({ received: '0', coming: '5' })]).gateways,
    move,
  );
  assert.equal(back?.choice, null);
  assert.match(back?.stays[0] ?? '', /goods came on it before and went back/u);
  const without = person([line()], false);
  assert.deepEqual(await stillToComeQuestion(view, without.gateways, move), {
    choice: null,
    stays: [
      'PO-1, line 2 stays on the order: you may not change lines of this order.',
    ],
  });
  // A form sent by hand gets no further.
  assert.deepEqual(
    await takeOffOrders(view, without.gateways, move, off('l1~2')),
    [
      'PO-1, line 2 stays on the order: you may not change lines of this order.',
    ],
  );
  assert.deepEqual(without.writes, []);
});

test('only what was read is taken off, down to what came', async () => {
  const seen = person([
    line(),
    line({
      orderLineId: 'l2',
      order: 'PO-2',
      received: '0',
      receipted: false,
      coming: '5',
    }),
  ]);
  assert.deepEqual(
    await takeOffOrders(view, seen.gateways, move, off('l1~2 l2~5')),
    [
      'PO-1, line 2 now orders 3 EA, what is here of it. 2 EA taken off.',
      'PO-2, line 2 was taken off the order.',
    ],
  );
  const operation = (local: string) =>
    `northstar.app:operation.${ORDER}_lines_${local}`;
  assert.deepEqual(seen.writes, [
    [
      operation('update'),
      { recordId: 'l1', expectedRevision: 4, patch: { [QUANTITY]: '3' } },
    ],
    [operation('archive'), { recordId: 'l2', expectedRevision: 4 }],
  ]);
  const newer = person([line({ received: '4', coming: '1' })]);
  const said = await takeOffOrders(view, newer.gateways, move, off('l1~2'));
  assert.deepEqual(newer.writes, [], 'an old yes changed the order');
  assert.match(said[0]!, /not as it was when you confirmed/u);
  const kept = person([line()]);
  await takeOffOrders(view, kept.gateways, move, {
    ...off('l1~2'),
    [STILL_TO_COME]: 'keep',
  });
  assert.deepEqual(kept.writes, [], 'an order was changed unasked');
});

test('only a move after which arrivals are no longer held asks: not a way back, not a stage without a mark', () => {
  // Reopen lets go of the hold and leads back to Draft, where what arrives is
  // held. Paused carries no mark and has a shortcut from Draft into it.
  const app = changed(withOrderingFor(true), {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Paused' }],
    transitions: [
      { label: 'Pause', from: 'Open', to: 'Paused' },
      { label: 'Skip ahead', from: 'Draft', to: 'Paused' },
      { label: 'Finish', from: 'Paused', to: 'Closed' },
    ],
    stock: {
      lines: `${ns}relation.${JOB}_lines_parent`,
      moves: [
        { action: 'Reopen', does: 'releases' },
        { action: 'Finish', does: 'releases' },
      ],
    },
  });
  const catalog = catalogOf(app);
  assert.deepEqual(
    [
      'open',
      'reopen',
      'pause',
      'skip_ahead',
      'finish',
      'close',
      'cancel',
    ].filter((move) =>
      endsOrderedFor(catalog, `${ns}operation.${JOB}_action_${move}`),
    ),
    ['finish', 'close', 'cancel'],
    'a move that keeps what arrives says it does not',
  );
});
