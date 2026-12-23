// postgres-suite: postgres-235 (estimate 240 s)
/**
 * BOOKING-EDGES-1, round 6, with UNIT-EXCHANGE-1: a hire takes a loader out by
 * its own action, and its booking exchanges it for another. From that moment
 * the hire has the other one: the first is nobody's and comes back by its own
 * rule, the second cannot be booked away, and the hire's next action moves the
 * second, never the first. The link of the hire stays as it was signed. The
 * same with a role that moves stock and with one that does not: the booking
 * engine is called by two different writers.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import pg from 'pg';

import { COMPANY, NS } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  edgesRelease,
  edgesWorld,
  op,
} from '../helpers/booking-edges-world.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

type Patch = customization.CustomizationPatch;
const named = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const UNIT = TYPES.unit;
const entity = (type: string) => `${NS}:entity.${type}`;
const TRAILER = 'custom_trailers';
/** What each books: a loader, which is stock, or a trailer, which is not. */
const BOOKS = { custom_hires: UNIT, custom_loans: TRAILER } as const;
type Hire = keyof typeof BOOKS;
const HIRES = ['custom_hires', 'custom_loans'] as const;
const STOPPED = ['out', 'awaiting_check'];

/** Made as an owner makes them: the record, its booking, its exchange, and
 * the steps by which its own actions move the loader. */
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
  const states = [
    { label: 'Out', role: 'inProgress' },
    { label: 'Awaiting check', role: 'attention' },
  ];
  const transitions = [
    { label: 'Hand out', from: 'Available', to: 'Out' },
    { label: 'Take back', from: 'Out', to: 'Available' },
    { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
    { label: 'Checked', from: 'Awaiting check', to: 'Available' },
  ];
  add(
    { kind: 'extendLifecycle', entity: entity(UNIT), states, transitions },
    named('Trailers'),
    {
      kind: 'declareLifecycle',
      entity: entity(TRAILER),
      initial: 'Available',
      states: [{ label: 'Available', role: 'success' }, ...states],
      transitions,
    },
  );
  const trailer = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  for (const [type, label] of [
    [HIRES[0], 'Hires'],
    [HIRES[1], 'Loans'],
  ] as const)
    add(
      {
        ...named(label),
      },
      {
        kind: 'addLink',
        entity: entity(type),
        label: 'Loader',
        target: entity(BOOKS[type]),
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: entity(type),
        initial: 'Agreed',
        states: ['Agreed', 'On hire', 'Closed', 'Called off'].map((state) => ({
          label: state,
          role: 'inProgress',
        })),
        transitions: [
          { label: 'Start', from: 'Agreed', to: 'On hire' },
          { label: 'End', from: 'On hire', to: 'Closed' },
          { label: 'Call off', from: 'Agreed', to: 'Called off' },
        ],
      },
    );
  for (const type of HIRES) {
    const slot = customization.draftBookingSlot(
      customization.bookableResourceTargets(now()),
      customization.bookingOwnerTargets(now()),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(type),
          resourceEntityId: entity(BOOKS[type]),
          role: 'loader',
          roleLabel: 'Loader',
          fulfilment: 'tracked',
          maxBackdateDays: 2,
        },
      },
      type === HIRES[1] ? [trailer] : [],
    );
    add(...(type === HIRES[1] ? [trailer] : []), slot);
    if (type === HIRES[1])
      add(
        customization.draftResourceBlock(bookingRuleTargets(now()), {
          kind: 'declareResourceBlock',
          resourceBlock: {
            action: 'declare',
            resourceEntity: entity(TRAILER),
            fieldId: `${NS}:derived_state_field.machine.${TRAILER}`,
            values: STOPPED.map((state) => `${NS}:state.${TRAILER}_${state}`),
          },
        }),
      );
    const { slotId } = slot as { slotId: string };
    if (type === HIRES[0])
      add(
        customization.draftSlotStock(customization.slotStockTargets(now()), {
          action: 'linkStock',
          slotId,
          item: `${NS}:relation.${UNIT}_stock_item`,
          location: `${NS}:relation.${UNIT}_kept_at`,
          outLocation: `${NS}:relation.${UNIT}_out_at`,
        })[0],
      );
    add(
      draftSlotExchange(slotExchangeTargets(now()), {
        action: 'allowExchange',
        slotId,
      }),
      ...(
        [
          ['Start', 'hand_out'],
          ['End', 'take_to_check'],
        ] as const
      ).map(([action, move]) => ({
        kind: 'addLinkedStep',
        entity: entity(type),
        action,
        link: `${NS}:relation.${type}_loader`,
        operation: op(`${BOOKS[type]}_action_${move}`),
      })),
    );
  }
  return more;
}

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-exchange',
    edgesRelease(changes(), ['in_repair', ...STOPPED]),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
interface Booked {
  readonly bookingId: string;
  readonly revision: number;
}

/** A hire of `unit`, booked from now on, with the presses of its page. */
async function booked(w: Edges, type: Hire, name: string, unit: string) {
  const id = (await w.world.create(type, { name }, { loader: unit })).recordId;
  const stocked = type === HIRES[0];
  const press = async (
    verb: string,
    args: Record<string, ImmutableJsonValue>,
    other?: string,
  ) => {
    const operation = `${type}_loader_${verb}`;
    const reviewed =
      stocked && ['start', 'return', 'exchange'].includes(verb)
        ? await w.world.runtime.entry.run(manager, (view) =>
            w.world.runtime.operationGateway.previewUnitStock(
              view,
              op(operation),
              id,
              String(args.bookingId),
              COMPANY,
              ...(other ? ([other] as const) : []),
            ),
          )
        : null;
    return (
      await w.world.invoke(operation, {
        recordId: id,
        expectedRevision: (await w.world.read(type, id)).revision,
        arguments: { ...args, ...reviewed?.arguments },
      })
    ).capabilityResult as unknown as Booked;
  };
  const until = new Date(Date.now() + 6 * 3_600_000)
    .toLocaleString('sv-SE', { timeZone: 'America/Edmonton' })
    .replace(' ', 'T');
  const held = await press('hold', {
    resourceId: unit,
    quantity: '1',
    interval: { kind: 'now', end: until },
  });
  const { bookingId } = held;
  let { revision } = await press('confirm', {
    bookingId,
    bookingRevision: held.revision,
  });
  const go = async (verb: string, other?: string) => {
    ({ revision } = await press(
      verb,
      {
        bookingId,
        bookingRevision: revision,
        reason: null,
        ...(other ? { replacementResourceId: other } : {}),
      },
      other,
    ));
  };
  return {
    id,
    handOver: () => go('start'),
    exchange: (other: string) => go('exchange', other),
    /** What the review says of the stage the other one takes over. */
    stage: (other: string) =>
      w.world.runtime.entry.run(manager, (view) =>
        w.world.runtime.operationGateway.previewExchangeStage(
          view,
          op(`${type}_loader_exchange`),
          id,
          bookingId,
          COMPANY,
          other,
        ),
      ),
    giveBack: () => go('return'),
    /** One of its own actions; the unit it says it moves, and how. */
    act: async (action: string) => {
      const reviewed = await w.review(type, id, action);
      const line = reviewed.review.moveLines![0]!;
      if (reviewed.grant) await w.confirm(type, action, reviewed);
      return [line.targetRecordId, line.outcome];
    },
  };
}
const refused = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as { code?: string }).code ?? String(error),
  );
const HELD = 'MODULE_RECORD_STILL_HELD';
/** Units of the type this hire books, the stocked ones with their stock. */
async function loaders(w: Edges, type: Hire, code: string, count = 2) {
  const units: string[] = [];
  const make = type === HIRES[0] ? await w.setting(code) : undefined;
  for (let i = 1; i <= count; i += 1) {
    const name = `Loader ${code}${String(i)}`;
    units.push(
      (make
        ? await make.unit(name)
        : await w.world.create(TRAILER, { name }, {})
      ).recordId,
    );
  }
  if (make) await openingStock(w.world, make.stock, make.kept, String(count));
  return units;
}
/** The holds of a unit, with the source and the moment each began or ended. */
async function holds(w: Edges, unit: string) {
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  try {
    return (
      await admin.query<{
        holder: string;
        source: string;
        from: string;
        until: string | null;
      }>(
        `SELECT holder_id::text AS holder, source, taken_at::text AS "from", let_go_at::text AS until
           FROM platform.record_holds WHERE held_id=$1 ORDER BY taken_at, hold_id`,
        [unit],
      )
    ).rows;
  } finally {
    await admin.end();
  }
}

for (const type of HIRES)
  test(`an exchanged loader passes the hold on, and the hire acts on the one it has (${type === HIRES[0] ? 'stock moves too' : 'no stock'})`, async () => {
    const w = await shared();
    const code = type === HIRES[0] ? 'X' : 'Y';
    const UNIT = BOOKS[type];
    const [first, second] = (await loaders(w, type, code)) as [string, string];
    const hire = await booked(w, type, `Hire ${code}`, first);
    await hire.handOver();
    assert.deepEqual(await hire.act('start'), [first, 'move']);
    assert.equal(await refused(w.move(UNIT, first, 'take_back')), HELD);

    await hire.exchange(second);
    // The first is nobody's: it comes back by its own rule.
    assert.equal(
      await refused(w.move(UNIT, first, 'take_back')),
      null,
      'the hire still has the loader that came back',
    );
    assert.equal(await w.state(UNIT, first), 'available');
    // The second is the hire's from that very moment.
    const [was, is] = [
      (await holds(w, first)).at(-1)!,
      (await holds(w, second)).at(-1)!,
    ];
    assert.deepEqual(
      [is.holder, is.source, is.until],
      [hire.id, 'exchange', null],
      'the hire does not have the loader that went out',
    );
    assert.equal(was.until, is.from, 'no moment is lost or counted twice');
    // And it stands where the first one stood, by its own action.
    assert.equal(
      await w.state(UNIT, second),
      'out',
      'the loader that went out can still be booked',
    );
    assert.equal(
      await refused(w.move(UNIT, second, 'take_back')),
      HELD,
      'the loader that went out can be booked away',
    );
    // Another hire that ends does not bring it back either, and the first
    // loader goes on its next hire meanwhile.
    const next = await booked(w, type, `Hire ${code} next`, first);
    await next.handOver();
    assert.deepEqual(await next.act('start'), [first, 'move']);

    // The hire ends: the loader it has now goes to the check, not the one its
    // link names, which is out with somebody else.
    assert.deepEqual(
      await hire.act('end'),
      [second, 'move'],
      'the hire moved the loader it was first given',
    );
    assert.equal(await w.state(UNIT, second), 'awaiting_check');
    assert.equal(await w.state(UNIT, first), 'out');
    await hire.giveBack();
    assert.equal(await refused(w.move(UNIT, second, 'checked')), null);
    assert.deepEqual(await next.act('end'), [first, 'move']);
    await next.giveBack();
  });

test('returned before the hire ends, and exchanged twice or before the hand-over: always the loader of the booking', async () => {
  const w = await shared();
  const type = HIRES[1];
  const UNIT = BOOKS[type];
  const [a, b, c] = (await loaders(w, type, 'Z', 3)) as [
    string,
    string,
    string,
  ];
  const hire = await booked(w, type, 'Hire Z', a);
  // Before the hand-over the booking takes the other one; nobody had it yet.
  await hire.exchange(b);
  await hire.handOver();
  assert.deepEqual(
    await hire.act('start'),
    [b, 'move'],
    'the hire took the loader it no longer books',
  );
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal(await refused(w.move(UNIT, b, 'take_back')), HELD);
  await hire.exchange(c);
  assert.equal(await refused(w.move(UNIT, b, 'take_back')), null);
  assert.equal(await refused(w.move(UNIT, c, 'take_back')), HELD);
  // At a stage no action of the other one leads to, it is refused, in the
  // review and at the press, and nothing is changed.
  await w.move(UNIT, c, 'take_to_check');
  assert.deepEqual(await hire.stage(a), {
    entityId: entity(UNIT),
    fromStateId: `${NS}:state.${UNIT}_available`,
    toStateId: `${NS}:state.${UNIT}_awaiting_check`,
    operationId: null,
  });
  const refusal = await hire.exchange(a).then(
    () => 'exchanged',
    (error: unknown) => (error as Error).message,
  );
  assert.equal(
    refusal,
    'booking.exchangeNoStage',
    'the hire was given a loader its own next action cannot move',
  );
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal((await holds(w, c)).at(-1)!.until, null);
  // The return lets go of it; the hire's own end still moves that one.
  await hire.giveBack();
  assert.deepEqual(await hire.act('end'), [c, 'alreadyMoved']);
  assert.equal(await w.state(UNIT, c), 'awaiting_check');
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal(await refused(w.move(UNIT, c, 'checked')), null);
});
