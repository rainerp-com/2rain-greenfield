/**
 * CHECK-JOIN-1: things of a made-up trade that are lent out, on a record that has
 * stages of its own too, and what a booking says beside those stages: a row of
 * its own for each role. What the engine asks for inside is stated by its own
 * lane; here stands only where a booking begins and leads to, for the tests of
 * the walk. No code names these types; every part is a change of Customize.
 */
import assert from 'node:assert/strict';

import '../../packages/canonical-model/src/config-blocks.js';
import {
  configBlocks,
  dropConfigBlock,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Need,
  type Stages,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  rows,
  target,
} from '../../packages/canonical-model/src/record-fact.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import { entity, id, stages, type } from './config-made-up.js';

/** Changes, one after another; one that needs to see the design is a function. */
type Change = Row | ((design: Row) => unknown);
function lentDesign(changes: readonly Change[]): Row {
  const base = hireBase();
  let design = base;
  const all: CustomizationPatch[] = [];
  for (const one of changes) {
    const next = typeof one === 'function' ? one(design) : one;
    all.push(...([next].flat() as CustomizationPatch[]));
    const applied = applyCustomizationPatches(base, all);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied).slice(0, 600),
    );
    design = (applied as { authored: Row }).authored;
  }
  return design;
}
export const roleOf = (owner: string, thing: string) =>
  id(`slot.custom_${owner}_${thing}`);
/** This type lends one of those, only while it stands in these stages. */
const lends =
  (owner: string, thing: string): Change =>
  (design) => {
    const offers = bookableResourceTargets(design as never);
    const resource = draftBookableResource(offers, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(thing) },
    });
    const slot = draftBookingSlot(
      offers,
      bookingOwnerTargets(design as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          ...{ action: 'declare', role: thing, fulfilment: 'tracked' },
          ...{ maxBackdateDays: 1, roleLabel: 'Sled' },
          ...{ ownerEntityId: entity(owner), resourceEntityId: entity(thing) },
        },
      },
      [resource],
    );
    return [resource, slot];
  };
const lendsOnlyIn =
  (
    owner: string,
    thing: string,
    states: readonly string[],
    release: boolean,
  ): Change =>
  (design) =>
    draftBookingStates(bookingStatesTargets(design), {
      kind: 'limitBookingStates',
      bookingStates: {
        ...{ action: 'limit', slotId: roleOf(owner, thing), states },
        ...(release ? { release } : {}),
      },
    });
/** An outing that is planned, agreed and over, and lends a sled in these stages
 * alone; `release`: it leaves them only when none is lent any more. */
export const outing = (
  only: readonly string[] = ['Agreed'],
  release = true,
): Row =>
  lentDesign([
    ...[type('Sled'), type('Outing')],
    stages('outing', ['Planned', 'Agreed', 'Agree'], ['Agreed', 'Over', 'End']),
    lends('outing', 'sled'),
    lendsOnlyIn('outing', 'sled', only, release),
  ]);

/** Where a booking stands, by the words of its engine. */
const STANDS = {
  none: ['nothing is lent', null],
  held: ['held', 'hold'],
  confirmed: ['confirmed', 'confirmed'],
  out: ['handed over', 'inUse'],
  // A page sees only one that still stands.
  back: ['back', null],
  off: ['cancelled', null],
} as const;
type Stand = keyof typeof STANDS;
const FREE: readonly Stand[] = ['none', 'back', 'off'];
const MOVES: Readonly<Record<string, readonly [readonly Stand[], Stand?]>> = {
  hold: [FREE, 'held'],
  confirm: [['held'], 'confirmed'],
  cancel: [['held', 'confirmed'], 'off'],
  start: [['confirmed'], 'out'],
  return: [['out'], 'back'],
  changeInterval: [['held', 'confirmed', 'out']],
};
const bookingOf = (op: Row) => op.booking as Row | undefined;
/** The stages of the record that a booking act is kept to (0141). */
function keptTo(design: Row, { precondition, booking }: Row) {
  const named = new Set(
    [...JSON.stringify(precondition ?? null).matchAll(/"value":"([^"]+)"/gu)]
      .map(([, one]) => one!)
      .filter((one) => one.includes(':state.')),
  );
  return ['hold', 'confirm', 'changeInterval'].includes(
    String((booking as Row).operation),
  ) && named.size
    ? [...named]
    : undefined;
}
/** While this runs, a booking states its row, and its engine is not “not
 * known” for the rest. */
export async function withRows<T>(work: () => T | Promise<T>): Promise<T> {
  const engine = configBlocks().find(({ block }) => block === 'engine act')!;
  const { 'operations.booking': ours, ...open } = engine.open!;
  assert.ok(ours);
  dropConfigBlock(engine.block);
  registerConfigBlock({
    ...engine,
    open,
    states: (design) =>
      engine.states({
        ...(design as Row),
        operations: rows(design, 'operations').filter((op) => !bookingOf(op)),
      }),
  });
  registerConfigBlock({
    block: 'lent',
    reads: { operations: 'booking@any' },
    states: (given) => {
      const design = given as Row;
      const booked = rows(design, 'operations').filter(
        (op) => op.lifecycle !== 'retired' && bookingOf(op),
      );
      const of = new Map<string, Row[]>();
      for (const op of booked) {
        const role = String(bookingOf(op)!.slotId);
        of.set(role, [...(of.get(role) ?? []), op]);
      }
      const at = (role: string, one: Stand) => `${role} ${one}`;
      const needs: { actId: string; need: Need }[] = [];
      for (const [role, [first]] of of) {
        const { ownerEntity } = bookingOf(first!)!;
        const free = (
          op: Row | undefined,
          stands: readonly Stand[],
          says: string,
        ) =>
          needs.push({
            actId: String(op!.operationId),
            need: {
              ...{ block: 'lent', where: { at: 'own' }, says },
              want: {
                ...{ kind: 'stage', row: role },
                stateIds: stands.map((one) => at(role, one)),
              },
              otherwise: 'refuse',
              cure: 'Take it back, or call it off first.',
            },
          });
        const operationOf = (test: (effect: Row) => boolean) =>
          rows(design, 'operations').find(({ effect }) => test(effect as Row));
        // `require_record_archivable`: it is not put away before.
        free(
          operationOf(
            ({ kind, entity: of }) =>
              kind === 'archiveRecordEffect' && target(of) === ownerEntity,
          ),
          FREE,
          'nothing may be lent any more',
        );
        const hold = of
          .get(role)!
          .find((op) => bookingOf(op)!.operation === 'hold')!;
        const inside = keptTo(design, hold);
        const { releaseOutsideStates } = bookingOf(hold)!;
        for (const machine of rows(design, 'stateMachines')) {
          if (target(machine.entity) !== ownerEntity) continue;
          const all = rows(machine, 'transitions');
          for (const { transitionId, toState } of all) {
            const op = operationOf(
              ({ transition }) => target(transition) === transitionId,
            );
            // `requireBookingsReleased`: it leaves the stages in which it may
            // have one only when none is there any more, where the limit says so.
            if (
              releaseOutsideStates === true &&
              !inside?.includes(target(toState))
            )
              free(op, FREE, 'nothing may be lent any more');
            // `record-finish.ts`: nor does it end while one is out.
            else if (
              !all.some((one) => target(one.fromState) === target(toState))
            )
              free(
                op,
                (Object.keys(STANDS) as Stand[]).filter((one) => one !== 'out'),
                'nothing may be out any more',
              );
          }
        }
      }
      return {
        stages: [...of].map(([role, [first]]): Stages => ({
          ...{ row: role, label: 'the sled', initial: at(role, 'none') },
          entityId: String(bookingOf(first!)!.ownerEntity),
          states: (Object.keys(STANDS) as Stand[]).map((one) => ({
            stateId: at(role, one),
            label: STANDS[one][0],
            reads: {
              state: STANDS[one][1],
            },
            ...(FREE.includes(one) ? { end: true as const } : {}),
          })),
        })),
        acts: booked.flatMap((op): Act[] => {
          const booking = bookingOf(op)!;
          const [from, to] = MOVES[String(booking.operation)] ?? [];
          assert.ok(from, String(booking.operation));
          const role = String(booking.slotId);
          const allowed = keptTo(design, op);
          const rights: ActRight[] = [
            { permissionId: target(op.permission), to: 'press' },
          ];
          return [
            {
              ...{ actId: String(op.operationId), block: 'lent' },
              label: String(op.label),
              entityId: String(booking.ownerEntity),
              by: { kind: 'person', rights },
              ...(allowed ? { from: allowed } : {}),
              beside: [
                {
                  row: role,
                  from: from.map((one) => at(role, one)),
                  ...(to ? { to: at(role, to) } : {}),
                },
              ],
              ...{ shows: [], fills: [], needs: [] },
              ...(to === 'off' ? { cancels: true as const } : {}),
            },
          ];
        }),
        needs,
      };
    },
  });
  try {
    return await work();
  } finally {
    dropConfigBlock('lent');
    dropConfigBlock(engine.block);
    registerConfigBlock(engine);
  }
}
