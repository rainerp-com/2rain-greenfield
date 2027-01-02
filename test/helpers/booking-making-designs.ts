/**
 * PICK-1: made-up records that book a lamp, one type for every way in which a
 * booking can be made. Nothing in the code names these types; each part is a
 * change of Customize.
 */
import {
  draftSlotKind,
  draftSlotMaking,
  slotKindTargets,
  slotMakingTargets,
  type SlotMakingTarget,
} from '../../packages/customization/src/index.js';
import { bookingDesign, books, slotOf, type Change } from './config-booking.js';
import type { Row } from './company-rule-fixture.js';
import { entity, lines, type } from './config-made-up.js';

export type Way = NonNullable<SlotMakingTarget['making']>;
export const LENGTH = { count: 3, unit: 'hours' } as const;
/** Each way: asked or right away, asked or a length, firm later or at once. */
export const WAYS: readonly Way[] = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({
  ...(n & 1 && { begins: 'now' as const }),
  ...(n & 2 && { length: LENGTH }),
  ...(n & 4 && { firm: 'atOnce' as const }),
}));
/** The lines that book in this way: those of `watch0` ask for all of it. Only
 * lines may ask for more than one of a kind. */
export const ownerOf = (n: number) => `watch${String(n)}_lines`;

export const choose =
  (owner: string, way: Way | null, role = 'lamp') =>
  (design: Row) =>
    draftSlotMaking(
      slotMakingTargets(design),
      way && Object.keys(way).length
        ? { action: 'chooseMaking', slotId: slotOf(owner, role), ...way }
        : { action: 'askMaking', slotId: slotOf(owner, role) },
    );
export const byKind =
  (owner: string, role = 'lamp') =>
  (design: Row) =>
    draftSlotKind(slotKindTargets(design), {
      action: 'askByKind',
      slotId: slotOf(owner, role),
      kind: entity('make'),
      short: 'stop',
    });

/** One type that books a lamp, by its name and by its make. */
export const watch = (
  n: number,
  one: boolean,
  more?: Row,
): readonly Change[] => {
  const way = { ...WAYS[n]!, ...(one && { amount: 'one' as const }) };
  const owner = ownerOf(n);
  return [
    type(`Watch${String(n)}`),
    lines(`watch${String(n)}`, 'Calls', [
      { label: 'Street', type: 'text', required: true },
    ]),
    books(owner, 'lamp', 'lamp', more),
    byKind(owner),
    ...(Object.keys(way).length ? [choose(owner, way)] : []),
  ];
};
/** Eight ways side by side in one design; the page of a make holds no more. */
export const everyWay = (one: boolean, more?: Row): Row =>
  bookingDesign([
    type('Make'),
    type('Lamp'),
    ...WAYS.flatMap((_way, n) => watch(n, one, more)),
  ]);
