/**
 * ROUTES-3A: work at a place, made of Customize members only, for two trades
 * and one made-up type. Test words only: no runtime code knows them.
 */
import assert from 'node:assert/strict';

import { DATE_TIME_PATCH_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import { routeSourceId } from '../../packages/canonical-model/src/route-source.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readyList } from './source-lists.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const at = (kind: string, local: string) =>
  `${N}${kind}.custom_${local}`;
export const local = (label: string) =>
  label.toLowerCase().replaceAll(' ', '_');

export interface PlaceTrade {
  readonly stop: string;
  readonly trip: string;
  /** What goes along and carries: links of the trip to one type. */
  readonly carriers?: readonly string[];
  readonly thing?: string;
  /** Lines of the stop whose total has to fit as well. */
  readonly lines?: string;
  readonly brings: string;
  readonly collects: string;
  readonly reloads: string;
  readonly gone: string;
  readonly open: string;
  readonly leave: string;
}
/** Machines brought to building sites and collected again. */
export const HAULAGE: PlaceTrade = {
  stop: 'Drops',
  trip: 'Runs',
  carriers: ['Lorry', 'Trailer'],
  thing: 'Diggers',
  brings: 'Deliver',
  collects: 'Pick up',
  reloads: 'Load again',
  open: 'To do',
  gone: 'Called off',
  leave: 'Set off',
};
/** A mechanic who goes to customers; nothing is carried. */
export const REPAIRS: PlaceTrade = {
  stop: 'House calls',
  trip: 'Days out',
  brings: 'Repair',
  collects: 'Check',
  reloads: 'None',
  open: 'Booked',
  gone: 'Declined',
  leave: 'Go',
};
/** Words that mean nothing: whoever knows a trade knows none of these. */
export const MADE_UP: PlaceTrade = {
  stop: 'Zorbs',
  trip: 'Flims',
  carriers: ['Quax', 'Drell'],
  thing: 'Plonks',
  lines: 'Smeets',
  brings: 'Wib',
  collects: 'Wob',
  reloads: 'Wub',
  open: 'Raw',
  gone: 'Moot',
  leave: 'Flum',
};
export const TRADES = [HAULAGE, REPAIRS, MADE_UP] as const;

const type = (label: string, fields: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: at('entity', local(from)),
  label,
  target: at('entity', local(to)),
  required: false,
});
const place = (on: string, label: string) => ({
  kind: 'addAddressField',
  schemaVersion: 'v6',
  entity: at('entity', local(on)),
  fieldId: at('field', `${local(on)}_${local(label)}`),
  label,
  required: false,
});
const moment = (on: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: DATE_TIME_PATCH_VERSION,
  target: { kind: 'tenantRecordType', recordTypeId: at('entity', local(on)) },
  fieldId: at('field', `${local(on)}_${local(label)}`),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const number = (label: string) => ({ label, type: 'decimal', scale: 2 });

/** The record types, links, dates and places; no plan yet. */
export function placeTypes(trade: PlaceTrade): unknown[] {
  const { stop, trip, thing, carriers = [] } = trade;
  const things = `${trip} things`;
  return [
    ...(carriers.length
      ? [
          type(things, [
            number('Carries'),
            number('Empty'),
            number('Pulls'),
            number('Whole'),
          ]),
          type(`${thing!} models`, [number('Weight')]),
          type(thing!, [number('Own weight')]),
          link(thing!, 'Model', `${thing!} models`),
        ]
      : []),
    type(trip),
    ...carriers.map((one) => link(trip, one, things)),
    moment(trip, 'Leaves'),
    moment(trip, 'Home by'),
    place(trip, 'Base'),
    {
      kind: 'declareLifecycle',
      entity: at('entity', local(trip)),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Out' }],
      transitions: [
        { label: trade.leave, from: 'Planned', to: 'Out' },
        { label: 'Back again', from: 'Out', to: 'Planned' },
      ],
    },
    type(stop, [
      { label: 'Turn', type: 'number' },
      { label: 'Takes', type: 'number' },
      {
        label: 'What',
        type: 'choice',
        options: [trade.brings, trade.collects, trade.reloads],
      },
      { label: 'Up front', type: 'yesNo' },
    ]),
    link(stop, 'Goes with', trip),
    ...(thing ? [link(stop, 'Thing', thing)] : []),
    ...(trade.lines
      ? [
          {
            kind: 'addLineTable',
            entity: at('entity', local(stop)),
            label: trade.lines,
            fields: [
              { label: 'What it is', type: 'text', required: true },
              { ...number('Heft'), required: true },
            ],
          },
          {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: at('entity', local(stop)),
            value: {
              kind: 'total',
              label: 'Heft in all',
              relationId: at('relation', `${local(stop)}_lines_parent`),
              aggregandFieldId: at('field', `${local(stop)}_lines_heft`),
            },
          },
        ]
      : []),
    moment(stop, 'Opens'),
    moment(stop, 'Shuts'),
    place(stop, 'Where'),
    {
      kind: 'declareLifecycle',
      entity: at('entity', local(stop)),
      initial: trade.open,
      states: [{ label: trade.open }, { label: trade.gone }],
      transitions: [
        { label: `Mark ${trade.gone}`, from: trade.open, to: trade.gone },
      ],
    },
  ];
}
export const names = (trade: PlaceTrade) => {
  const [stop, trip] = [local(trade.stop), local(trade.trip)];
  return {
    stopType: at('entity', stop),
    tripType: at('entity', trip),
    things: `${trip}_things`,
    tripLink: at('relation', `${stop}_goes_with`),
    stop: (label: string) => at('field', `${stop}_${local(label)}`),
    trip: (label: string) => at('field', `${trip}_${local(label)}`),
    does: (label: string) => at('option', `${stop}_what_${local(label)}`),
    gone: at('state', `${stop}_${local(trade.gone)}`),
    carrier: (label: string) => at('relation', `${trip}_${local(label)}`),
    /** A number of what goes along. */
    of: (carrier: string, label: string) =>
      `${at('relation', `${trip}_${local(carrier)}`)} ${at('field', `${trip}_things_${local(label)}`)}`,
    list: at('surface', `${stop}_list`),
    source: routeSourceId(at('entity', stop)),
  };
};
export const placePlan = (trade: PlaceTrade, more: Row = {}) => {
  const n = names(trade);
  return {
    kind: 'declarePlacePlan',
    entity: n.stopType,
    trip: n.tripLink,
    order: n.stop('Turn'),
    place: n.stop('Where'),
    from: n.stop('Opens'),
    until: n.stop('Shuts'),
    within: 'finish',
    minutes: n.stop('Takes'),
    leftOut: [n.gone],
    leaves: n.trip('Leaves'),
    back: n.trip('Home by'),
    start: n.trip('Base'),
    ends: 'start',
    speed: '100',
    ...more,
  };
};
/** What fits: the first carrier for what is up front, the second for the rest. */
export function whatFits(trade: PlaceTrade): Row[] {
  const { carriers, thing } = trade;
  if (!carriers) return [];
  const n = names(trade);
  const [front, rear] = carriers as [string, string];
  const say = (what: string, more: Row): Row => ({
    kind: 'declareLoadLimits',
    entity: n.stopType,
    say: what,
    ...more,
  });
  const thingLink = at('relation', `${local(trade.stop)}_thing`);
  const amount = [
    `${thingLink} ${at('field', `${local(thing!)}_own_weight`)}`,
    `${thingLink} ${at('relation', `${local(thing!)}_model`)} ${at('field', `${local(thing!)}_models_weight`)}`,
  ];
  const limit = (label: string, more: Row) =>
    say('limit', { limit: label, amount, ...more });
  return [
    say('does', {
      brings: [n.does(trade.brings)],
      collects: [n.does(trade.collects)],
      reloads: [n.does(trade.reloads)],
    }),
    say('carrier', {
      carrier: n.carrier(front),
      when: n.stop('Up front'),
      reach: 'anywhere',
    }),
    say('carrier', { carrier: n.carrier(rear), reach: 'end', aside: '15' }),
    limit(`On the ${front}`, {
      over: [n.carrier(front)],
      most: [n.of(front, 'Carries')],
    }),
    limit(`On the ${rear}`, {
      over: [n.carrier(rear)],
      most: [n.of(rear, 'Carries')],
    }),
    limit('Pulled', {
      over: [n.carrier(rear)],
      counts: [n.of(rear, 'Empty')],
      most: [n.of(front, 'Pulls')],
    }),
    ...(trade.lines
      ? [
          limit('By its lines', {
            amount: [n.stop('Heft in all')],
            over: [n.carrier(front)],
            most: [n.of(front, 'Carries')],
          }),
        ]
      : []),
    limit('All together', {
      over: [n.carrier(front), n.carrier(rear)],
      counts: [n.of(front, 'Empty'), n.of(rear, 'Empty')],
      most: [n.of(front, 'Whole')],
      ungiven: 'say',
    }),
  ];
}
/** Everything of one trade, with the ready list over its plan. */
export const placeDesign = (trade: PlaceTrade): unknown[] => [
  ...placeTypes(trade),
  placePlan(trade),
  ...whatFits(trade),
  readyList(names(trade).source),
  leaveRule(trade),
];
/** Nobody leaves with an order that does not hold. */
export const leaveRule = (trade: PlaceTrade, more: Row = {}) => ({
  kind: 'guardMove',
  entity: names(trade).tripType,
  action: trade.leave,
  requires: { kind: 'planHolds', plan: names(trade).stopType },
  // Who carries nothing is only told.
  ...(trade.carriers ? {} : { otherwise: 'warn' }),
  ...more,
});

/** The design after these members, each a member or a function of the design. */
export function placed(base: Row, members: readonly unknown[]): Row {
  const chain: unknown[] = [];
  let authored = base;
  for (const one of members) {
    const member =
      typeof one === 'function'
        ? (one as (design: Row) => unknown)(authored)
        : one;
    const parsed = parseCustomizationPatch(member);
    assert.equal(
      parsed.status,
      'parsed',
      JSON.stringify([member, parsed]).slice(0, 900),
    );
    chain.push((parsed as { patch: unknown }).patch);
    const applied = applyCustomizationPatches(base, chain as never);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify([member, applied]).slice(0, 900),
    );
    authored = (applied as unknown as { authored: Row }).authored;
  }
  return authored;
}
