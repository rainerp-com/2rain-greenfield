/**
 * STANDING-YES-1: which moves a program never makes by itself where they have
 * something to say, whoever signed for them. It is asked of the design: neither a
 * text nor a name decides it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { aPersonReadsFirst } from '../../packages/postgres-provider/src/standing-yes.js';
import { standingYesWords } from '../../packages/postgres-provider/src/standing-yes-words.js';
import {
  AuthenticatedRequestEntryAdapter,
  leasedAsk,
} from '../../packages/runtime/src/request-context.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  JOB,
  ns,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';

const TYPE = `${ns}entity.${JOB}`;
const app = withOrderingFor();
const payload = projectionPayload<StorageTargetPayloadV1>(
  parseCompiledApplication(
    rentalApplication(app as never, customPermissionBindings(app)),
  ).application.compiled,
  PROJECTION_FAMILY_IDS.operationCatalog,
);
const catalog = parsePinnedOperationCatalog(payload as never);
type Catalog = typeof catalog;
const reads = (name: string, plans: readonly object[] = [], all = catalog) =>
  aPersonReadsFirst(
    {
      projections: {
        operation: { payload },
        surface: { payload: { billingPlans: plans } },
      },
    } as never,
    all,
    all.find(
      ({ operationId }) =>
        operationId === `${ns}operation.${JOB}_action_${name}`,
    )!,
  );

test('a move that ends what is still on order, and none that ends nothing', () => {
  assert.equal(reads('close'), true);
  assert.equal(reads('open'), false);
});

test('a move of a type that can be called off, where price rules charge', () => {
  const off = {
    operationId: `${ns}operation.${JOB}_action_call_off`,
    lifecycle: 'active',
    effect: {
      kind: 'transitionStateEffect',
      cancels: true,
      entity: { targetId: TYPE },
    },
  } as unknown as Catalog[number];
  assert.equal(reads('open', [{}], [...catalog, off]), true);
  assert.equal(reads('open', [], [...catalog, off]), false);
});

test('a move that sends out a thing for which later bookings may stand', () => {
  const { effect } = catalog.find(
    ({ operationId }) => operationId === `${ns}operation.${JOB}_action_open`,
  )! as { effect: { stateFieldId?: string; toStateId?: string } };
  const booked = {
    operationId: 'northstar.app:operation.custom_vorpal_hold',
    lifecycle: 'active',
    effect: { kind: 'registeredCapabilityEffect' },
    booking: {
      resourceEntity: TYPE,
      resourceBlocks: {
        fieldId: effect.stateFieldId,
        later: [effect.toStateId],
      },
    },
  } as unknown as Catalog[number];
  assert.equal(reads('open', [], [...catalog, booked]), true);
});

test('one function signs a yes, and with nobody present only for an act of a leased standing yes', () => {
  const source = readFileSync(
    'packages/runtime/src/semantic-operation-gateway.ts',
    'utf8',
  );
  // The key is private to its class; the second place compares and signs nothing.
  assert.equal(
    source.split("createHmac('sha256', this.#confirmationKey)").length,
    3,
  );
  const from = source.indexOf('  issueConfirmationGrant(\n');
  const asks = source.indexOf(
    '!standing?.operations?.includes(operationId)',
    from,
  );
  const signs = source.indexOf('const signature = createHmac(', from);
  assert.ok(from > 0 && asks > from && signs > asks);
  // And what it signs then is no person's yes.
  assert.match(
    source.slice(signs, signs + 200),
    /standingProofOf\(standing\)/u,
  );
});

test('the sum of a day tells of other records too: only who reads them all is told it', () => {
  const told = {
    document_id: '',
    program: 'Reminders',
    holder: 'Kim',
    signed_at: new Date('2026-12-30T18:00:00Z'),
    measure: 'field',
    counted_type: 'type',
    counted_field: 'field',
    called_in: 'CAD',
    most_count: 5,
    most_one: '10000',
    most_day: '15000',
    figure: '1500',
    day_n: 2,
    day_sum: '10000',
  };
  assert.match(
    standingYesWords(told, 'UTC', true, true),
    /This one: CAD 15\.00\. That day so far: CAD 100\.00, 2 in all\./u,
  );
  const own = standingYesWords(told, 'UTC', true, false);
  assert.match(own, /This one: CAD 15\.00\. This was number 2 of that day\./u);
  assert.doesNotMatch(own, /so far/u);
});

test('the step of an action, which has a copy of its request, is no use of a standing yes and no fault', async () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const leased = await new AuthenticatedRequestEntryAdapter(() =>
    Promise.resolve({
      tenantId: id(1),
      environmentId: id(2),
      principalId: id(3),
      standing: {
        authorityId: id(4),
        holderId: id(5),
        companyId: id(6),
        work: `ask:${id(7)}`,
        leaseToken: id(8),
        executor: 'robot',
        operations: ['northstar.app:operation.custom_zarf_action_agree'],
      },
    }),
  ).enter({});
  assert.equal(leasedAsk(leased)?.leaseToken, id(8));
  assert.equal(leasedAsk({ ...leased, requestId: id(9) }), null);
});
