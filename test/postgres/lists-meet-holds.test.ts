// postgres-suite: postgres-300 (estimate 200 s)
/**
 * BATCH-262, STEPS-1 with BOOKING-EDGES-1 and SERVICE-DUE-1, on PostgreSQL. A
 * rent takes a loader out and lets it go by lists of steps: where the loader's
 * own rule refuses, the rent goes on and has nothing it should not have; after
 * an exchange every step of the list is about the loader the rent has now; and
 * a list that would make a service while the last is open says so in its
 * review.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import pg from 'pg';

import { NS } from '../agent/agent-world.js';
import { stepActionLine } from '../../apps/web/src/step-actions.js';
import {
  draftOpenedRecord,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { booked, holds } from '../helpers/booking-edges-exchange.js';
import {
  edgesRelease,
  edgesWorld,
  op,
  type Reviewed,
} from '../helpers/booking-edges-world.js';
import {
  composeThreeInOne,
  normalized,
} from '../helpers/three-in-one-setup.js';

type Patch = customization.CustomizationPatch;
const entity = (type: string) => `${NS}:entity.${type}`;
const field = (local: string) => `${NS}:field.${local}`;
const [LOADER, RENT, SERVICE, PAPER] = [
  'custom_trailers',
  'custom_rents',
  'custom_services',
  'custom_papers',
] as const;
const MAKE = 'Make service';
const RULE = 'Count the loader before it goes back.';

function changes(): Patch[] {
  const { base, changes: own } = composeThreeInOne();
  const more: Patch[] = [];
  const add = (...patches: unknown[]) => more.push(...(patches as Patch[]));
  const now = () => {
    const applied = customization.applyCustomizationPatches(base, [
      ...own.map((change) => change.patch),
      ...more,
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const type = (
    label: string,
    local: string,
    fields: readonly object[],
    stages: readonly string[],
    moves: readonly (readonly [
      label: string,
      from: string,
      to: string,
      cancels?: true,
    ])[],
  ) =>
    add(
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to, cancels]) => ({
          label: action,
          from,
          to,
          ...(cancels ? { cancels } : {}),
        })),
      },
    );
  type('Papers', PAPER, [], ['Open', 'Passed'], [['Pass', 'Open', 'Passed']]);
  type(
    'Trailers',
    LOADER,
    [
      { label: 'Counted', type: 'text' },
      { label: 'Ready', type: 'text' },
      { label: 'Last serviced', type: 'date' },
    ],
    ['Available', 'Out', 'Sold', 'Set aside'],
    [
      ['Hand out', 'Available', 'Out'],
      ['Take back', 'Out', 'Available'],
      ['Sell', 'Available', 'Sold'],
      ['Set aside', 'Out', 'Set aside'],
    ],
  );
  type(
    'Services',
    SERVICE,
    [
      { label: 'Done on', type: 'date' },
      { label: 'Read on', type: 'date' },
      { label: 'Hours', type: 'decimal', scale: 1 },
      { label: 'Why lower', type: 'text' },
    ],
    ['Planned', 'Done'],
    [['Finish', 'Planned', 'Done']],
  );
  type(
    'Rents',
    RENT,
    [
      { label: 'Read on', type: 'date' },
      { label: 'Hours', type: 'decimal', scale: 1 },
    ],
    [
      'Agreed',
      'On hire',
      'Closed',
      'Settled',
      'Written off',
      'Called off',
      'Given up',
    ],
    [
      ['Start', 'Agreed', 'On hire'],
      ['Close', 'On hire', 'Closed'],
      ['Settle', 'On hire', 'Settled'],
      ['Write off', 'On hire', 'Written off'],
      ['Call off', 'On hire', 'Called off', true],
      ['Give up', 'On hire', 'Given up', true],
    ],
  );
  const link = (from: string, label: string, to: string) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(to),
    required: false,
  });
  /** The loader's own rule: this field is filled before that move. */
  const needs = (name: string, action: string, message: string) => ({
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId: `${NS}:rule.${LOADER}_${name}`,
      targetId: entity(LOADER),
      boundOperationIds: [op(`${LOADER}_action_${action}`)],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message,
      fieldAnchors: [field(`${LOADER}_${name}`)],
      predicate: {
        schemaVersion: 'v6',
        kind: 'required',
        operand: {
          schemaVersion: 'v6',
          kind: 'field',
          fieldId: field(`${LOADER}_${name}`),
          select: 'value',
        },
      },
    },
  });
  add(
    link(LOADER, 'Paper', PAPER),
    link(RENT, 'Loader', LOADER),
    link(RENT, 'Paper', PAPER),
    link(SERVICE, 'Rent', RENT),
    link(SERVICE, 'Loader', LOADER),
    {
      kind: 'addMeterReading',
      entity: entity(SERVICE),
      meter: 'Hours',
      link: `${NS}:relation.${SERVICE}_loader`,
      dayField: field(`${SERVICE}_read_on`),
      readingField: field(`${SERVICE}_hours`),
      reasonField: field(`${SERVICE}_why_lower`),
    },
    needs('counted', 'take_back', RULE),
    needs('ready', 'hand_out', 'Get the loader ready first.'),
    {
      kind: 'guardMove',
      entity: entity(LOADER),
      action: 'Take back',
      requires: {
        kind: 'linkedIn',
        link: `${NS}:relation.${LOADER}_paper`,
        states: ['Passed'],
        whenEmpty: 'allow',
      },
      otherwise: 'warn',
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: MAKE,
      source: entity(LOADER),
      target: {
        kind: 'create',
        entity: entity(SERVICE),
        backLink: `${NS}:relation.${SERVICE}_loader`,
        header: [
          { from: field(`${LOADER}_name`), to: field(`${SERVICE}_name`) },
        ],
        repeat: 'eachPress',
      },
    },
    {
      kind: 'declareDue',
      entity: entity(LOADER),
      followUp: `${NS}:relation.${SERVICE}_loader`,
      label: 'Yearly service',
      every: '365',
      unit: 'day',
      soonDays: '30',
      doneStates: [`${NS}:state.${SERVICE}_done`],
      doneDay: field(`${SERVICE}_done_on`),
      startDay: field(`${LOADER}_last_serviced`),
    },
  );
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(LOADER) },
    },
  );
  const slot = customization.draftBookingSlot(
    customization.bookableResourceTargets(now()),
    customization.bookingOwnerTargets(now()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(RENT),
        resourceEntityId: entity(LOADER),
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );
  add(resource, slot);
  add(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(LOADER),
        fieldId: `${NS}:derived_state_field.machine.${LOADER}`,
        values: [
          `${NS}:state.${LOADER}_out`,
          `${NS}:state.${LOADER}_set_aside`,
        ],
      },
    }),
  );
  add(
    draftSlotExchange(slotExchangeTargets(now()), {
      action: 'allowExchange',
      slotId: (slot as { slotId: string }).slotId,
    }),
  );
  const make = (
    now() as { operations: { label?: string; operationId: string }[] }
  ).operations.find(({ label }) => label === MAKE)!.operationId;
  const step = (action: string, operation: string, goesOn = false) => ({
    kind: 'addLinkedStep',
    entity: entity(RENT),
    action,
    link: `${NS}:relation.${RENT}_loader`,
    operation,
    ...(goesOn ? { whenRefused: 'goOn' } : {}),
  });
  add(
    step('Start', op(`${LOADER}_action_hand_out`), true),
    step('Close', op(`${LOADER}_action_take_back`), true),
    step('Settle', op(`${LOADER}_action_take_back`)),
    step('Settle', make),
    // A list of two steps on an action that also opens a record.
    ...['Call off', 'Give up'].map((action) => ({
      kind: 'addLinkedStep',
      entity: entity(RENT),
      action,
      link: `${NS}:relation.${RENT}_paper`,
      operation: op(`${PAPER}_action_pass`),
    })),
    step('Give up', op(`${LOADER}_action_set_aside`)),
    step('Write off', op(`${LOADER}_action_take_back`)),
    {
      kind: 'addLinkedStep',
      entity: entity(RENT),
      action: 'Write off',
      link: `${NS}:relation.${RENT}_paper`,
      operation: op(`${PAPER}_action_pass`),
    },
  );
  const offers = openedRecordTargets(normalized(now()));
  const opens = offers.find(
    (one) =>
      one.operation === op(`${RENT}_action_write_off`) &&
      one.opens.id === entity(SERVICE),
  );
  assert.ok(opens, 'a list of moves keeps an action from opening a record');
  add(
    draftOpenedRecord(offers, opens.operation, {
      record: opens.opens.id,
      link: opens.links[0]!.id,
      copies: [
        ...['name', 'read_on', 'hours'].map((name) => ({
          to: field(`${SERVICE}_${name}`),
          from: field(`${RENT}_${name}`),
        })),
        {
          to: `${NS}:relation.${SERVICE}_loader`,
          from: `${NS}:relation.${RENT}_loader`,
        },
      ],
    }),
  );
  return more;
}

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld('lists-meet-holds', edgesRelease(changes())));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;

const loader = async (
  w: Edges,
  name: string,
  values: Record<string, string> = { ready: 'yes', counted: 'yes' },
  links: Record<string, string> = {},
) => (await w.world.create(LOADER, { name, ...values }, links)).recordId;
const edit = async (w: Edges, id: string, values: Record<string, string>) =>
  w.world.invoke(`${LOADER}_update`, {
    recordId: id,
    expectedRevision: (await w.world.read(LOADER, id)).revision,
    patch: Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        field(`${LOADER}_${name}`),
        value,
      ]),
    ),
  });
const has = async (w: Edges, unit: string) =>
  (await holds(w, unit)).filter(({ until }) => !until).map((r) => r.holder);
/** How many services carry this name: each is made with its source's. */
const services = async (w: Edges, name: string): Promise<number> =>
  (await w.world.list(`${NS}:query.${SERVICE}_list`)).filter(
    (row) => row.values[field(`${SERVICE}_name`)] === name,
  ).length;
const outcomes = ({ review }: Reviewed) => [
  ...(review.moveLines ?? []).map((l) => [l.targetRecordId, l.outcome]),
  ...(review.actionLines ?? []).map((l) => [l.targetRecordId, l.outcome]),
];
const said = (result: { readonly capabilityResult?: unknown }) =>
  JSON.stringify(result.capabilityResult ?? null);

test('a step that takes the loader and stays undone leaves the rent with nothing', async () => {
  const w = await shared();
  const unit = await loader(w, 'Loader A', {});
  const rent = await booked(w, RENT, 'Rent A', unit);
  const reviewed = await w.review(RENT, rent.id, 'start');
  assert.ok(reviewed.grant, JSON.stringify(reviewed.review));
  await w.confirm(RENT, 'start', reviewed);
  assert.equal(await w.state(RENT, rent.id), 'on_hire');
  assert.equal(await w.state(LOADER, unit), 'available');
  assert.deepEqual(
    await holds(w, unit),
    [],
    'a rent has a loader that its step never took',
  );
});

test('where the step will not be done, the person who presses needs its right all the same', async () => {
  const w = await shared();
  const unit = await loader(w, 'Loader E');
  const rent = await booked(w, RENT, 'Rent E', unit);
  await w.move(LOADER, unit, 'sell');
  const told = await w.review(RENT, rent.id, 'start');
  assert.deepEqual(outcomes(told), [[unit, 'wrongState']]);
  assert.ok(told.grant, 'the owner said that the rent goes on without it');
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  const right = (set: string) =>
    admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${set} WHERE permission_id LIKE $1`,
      [`%${LOADER}%hand_out%`],
    );
  try {
    assert.ok((await right('now()')).rowCount, 'no right was taken away');
    const { review, grant } = await w.review(RENT, rent.id, 'start');
    assert.deepEqual(
      [review.moveLines![0]!.outcome, grant],
      ['permission', undefined],
      'a yes is offered to somebody who may not do the step',
    );
  } finally {
    await right('NULL');
    await admin.end();
  }
  await w.confirm(RENT, 'start', await w.review(RENT, rent.id, 'start'));
  assert.equal(await w.state(RENT, rent.id), 'on_hire');
  assert.deepEqual(await holds(w, unit), []);
});

test('a rent that ends lets the loader go also where the loader’s own rule keeps it out, and says so', async () => {
  const w = await shared();
  const unit = await loader(w, 'Loader B', { ready: 'yes' });
  const rent = await booked(w, RENT, 'Rent B', unit);
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  assert.deepEqual(await has(w, unit), [rent.id]);
  const result = await w.confirm(
    RENT,
    'close',
    await w.review(RENT, rent.id, 'close'),
  );
  assert.equal(await w.state(RENT, rent.id), 'closed');
  assert.equal(await w.state(LOADER, unit), 'out');
  assert.deepEqual(
    await has(w, unit),
    [],
    'a closed rent has its loader for ever',
  );
  assert.match(said(result), new RegExp(RULE.replace('.', '\\.'), 'u'));
  assert.match(said(result), /this record no longer has the linked one/u);
  // Whoever may brings it back by hand, once its own rule is met.
  await edit(w, unit, { counted: 'yes' });
  await w.move(LOADER, unit, 'take_back');
  assert.equal(await w.state(LOADER, unit), 'available');
});

test('after an exchange every step of the list is about the loader the rent has now, and so are the warnings', async () => {
  const w = await shared();
  const paper = (await w.world.create(PAPER, { name: 'Paper C' }, {})).recordId;
  const first = await loader(w, 'Loader C1');
  const second = await loader(w, 'Loader C2', undefined, { paper });
  const third = await loader(w, 'Loader C3');
  const rent = await booked(w, RENT, 'Rent C', first);
  assert.deepEqual(await rent.act('start'), [first, 'move']);
  await rent.exchange(second);
  assert.equal(await w.state(LOADER, second), 'out');
  assert.match(
    (await w.warnings(RENT, rent.id, 'settle')).join(' '),
    /Paper C/u,
    'the warnings are of the loader that was given back',
  );
  const reviewed = await w.review(RENT, rent.id, 'settle');
  assert.deepEqual(outcomes(reviewed), [
    [second, 'move'],
    [second, 'run'],
  ]);
  // Another exchange between the review and the yes: ask again.
  await rent.exchange(third);
  await assert.rejects(
    w.confirm(RENT, 'settle', reviewed),
    (error: { details?: { reason?: string } }) =>
      error.details?.reason === 'stale',
  );
  await w.confirm(RENT, 'settle', await w.review(RENT, rent.id, 'settle'));
  assert.equal(await w.state(LOADER, third), 'available');
  assert.deepEqual(
    [
      await services(w, 'Loader C1'),
      await services(w, 'Loader C2'),
      await services(w, 'Loader C3'),
    ],
    [0, 0, 1],
    'the service is made for a loader the rent gave back',
  );
  assert.deepEqual(await has(w, third), []);
});

test('a list that would make the next service while the last is open says so in the review, and nothing happens', async () => {
  const w = await shared();
  const unit = await loader(w, 'Loader D');
  await w.world.create(SERVICE, { name: 'Loader D' }, { loader: unit });
  const rent = await booked(w, RENT, 'Rent D', unit);
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  const { review, grant } = await w.review(RENT, rent.id, 'settle');
  assert.equal(grant, undefined, 'a yes that can never be carried out');
  assert.match(
    stepActionLine(review.actionLines![0]!, {
      kind: 'makeRecord',
      step: MAKE,
      target: 'Trailers Loader D',
      made: null,
      typeLabel: 'Trailers',
    } as never),
    /Make service: the last Services of this record is not finished yet\./u,
  );
  assert.equal(await w.state(RENT, rent.id), 'on_hire');
  assert.deepEqual(await has(w, unit), [rent.id]);
  assert.equal(await services(w, 'Loader D'), 1);
});

test('a list of steps and the record the same action opens are one confirmation: all of it, or nothing', async () => {
  const w = await shared();
  const paper = (await w.world.create(PAPER, { name: 'Paper F' }, {})).recordId;
  const unit = await loader(w, 'Loader F', { ready: 'yes' });
  const rent = await booked(w, RENT, 'Rent F', unit, false, { paper });
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  const press = async () =>
    w.confirm(RENT, 'write_off', await w.review(RENT, rent.id, 'write_off'));
  const stands = async () => [
    await w.state(RENT, rent.id),
    await w.state(LOADER, unit),
    await w.state(PAPER, paper),
    await services(w, 'Rent F'),
  ];
  await assert.rejects(
    press(),
    (error: { details?: { message?: string } }) =>
      error.details?.message === RULE,
  );
  assert.deepEqual(await stands(), ['on_hire', 'out', 'open', 0]);
  await edit(w, unit, { counted: 'yes' });
  const done = await press();
  assert.ok(done.opened, 'the record was left out without a word');
  assert.deepEqual(await stands(), ['written_off', 'available', 'passed', 1]);
});

test('a cancelled rent lets its loader go, also when the only step of its list is about something else', async () => {
  const w = await shared();
  const paper = (await w.world.create(PAPER, { name: 'Paper G' }, {})).recordId;
  const unit = await loader(w, 'Loader G');
  const rent = await booked(w, RENT, 'Rent G', unit, false, { paper });
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  await rent.cancel();
  assert.deepEqual(await has(w, unit), [rent.id]);
  await w.confirm(RENT, 'call_off', await w.review(RENT, rent.id, 'call_off'));
  assert.equal(await w.state(PAPER, paper), 'passed');
  assert.deepEqual(await has(w, unit), [], 'a cancelled rent keeps its loader');
});

test('a cancelled rent whose second step is about a loader that another rent has too can be confirmed', async () => {
  const w = await shared();
  const paper = (await w.world.create(PAPER, { name: 'Paper H' }, {})).recordId;
  const unit = await loader(w, 'Loader H');
  const rent = await booked(w, RENT, 'Rent H', unit, false, { paper });
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  const other = (
    await w.world.create(RENT, { name: 'Other H' }, { loader: unit })
  ).recordId;
  await w.confirm(RENT, 'start', await w.review(RENT, other, 'start'));
  assert.deepEqual((await has(w, unit)).sort(), [rent.id, other].sort());
  await rent.cancel();
  const reviewed = await w.review(RENT, rent.id, 'give_up');
  assert.deepEqual(outcomes(reviewed), [
    [paper, 'move'],
    [unit, 'stillHeld'],
  ]);
  const why = await w.confirm(RENT, 'give_up', reviewed).then(
    () => null,
    (error: { details?: { reason?: string } }) => error.details?.reason ?? '?',
  );
  assert.equal(why, null, 'the first step let go of what the second is about');
  assert.deepEqual(await has(w, unit), [other]);
  assert.equal(await w.state(LOADER, unit), 'out');
});

test('a lower reading in the record a step opens refuses the whole step, and says that it was not recorded', async () => {
  const w = await shared();
  const paper = (await w.world.create(PAPER, { name: 'Paper I' }, {})).recordId;
  const unit = await loader(w, 'Loader I');
  const { recordId: last } = await w.world.create(
    SERVICE,
    {
      name: 'Last I',
      read_on: '2026-01-05',
      hours: '100',
      done_on: '2026-01-05',
    },
    { loader: unit },
  );
  await w.move(SERVICE, last, 'finish');
  const rent = await booked(w, RENT, 'Rent I', unit, false, { paper });
  await w.world.invoke(`${RENT}_update`, {
    recordId: rent.id,
    expectedRevision: (await w.world.read(RENT, rent.id)).revision,
    patch: {
      [field(`${RENT}_read_on`)]: '2026-01-06',
      [field(`${RENT}_hours`)]: '50',
    },
  });
  assert.deepEqual(await rent.act('start'), [unit, 'move']);
  await assert.rejects(
    w
      .review(RENT, rent.id, 'write_off')
      .then((reviewed) => w.confirm(RENT, 'write_off', reviewed)),
    (error: Error) => {
      assert.match(
        error.message,
        /^Write off was not recorded, because it also opens a Services record and that was refused\. .*Hours.* Nothing was changed\.$/u,
      );
      return true;
    },
  );
  assert.equal(await w.state(RENT, rent.id), 'on_hire');
  assert.equal(await services(w, 'Rent I'), 0);
});
