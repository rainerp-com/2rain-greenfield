/**
 * OUTSIDE-1-A6: the made-up types of button-lists-design with places for files:
 * a zibbet has photos of two kinds and plain papers, its things have shots; a
 * quillon has pictures and papers, its two lists have a place each.
 */
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import {
  entity,
  gaffles,
  GAFFLE,
  LENT,
  makeQuillon,
  MAKE,
  QUIL,
  SOLD,
  THINGS,
  types,
  ZIB,
} from './button-lists-design.js';
import { composeSteps } from './three-in-one-setup.js';

type Members = ReturnType<typeof documentFieldMembers>;
const members = (
  of: string,
  label: string,
  maxCount: number,
  kinds: readonly string[] = [],
) => documentFieldMembers(entity(of), label, { maxCount, categories: kinds });
/** A place as a change of the button names it. */
const place = (made: Members, kind = 0) => {
  const [field, ...kinds] = made as unknown as {
    fieldId: string;
    categoryId?: string;
  }[];
  const { categoryId } = kinds[kind] ?? {};
  return {
    field: field!.fieldId,
    ...(categoryId && { kind: categoryId }),
  };
};
const photos = members(ZIB, 'Photos', 4, ['Front', 'Back']);
const papers = members(ZIB, 'Papers', 5);
const shots = members(THINGS, 'Shots', 3);
const pictures = members(QUIL, 'Pictures', 3, ['Seen']);
const letters = members(QUIL, 'Letters', 5);
const snaps = members(LENT, 'Snaps', 3);
const views = members(SOLD, 'Views', 3);
const marks = members(GAFFLE, 'Marks', 2);
export const PLACE = {
  front: place(photos),
  back: place(photos, 1),
  papers: place(papers),
  shots: place(shots),
  seen: place(pictures),
  letters: place(letters),
  snaps: place(snaps),
  views: place(views),
  marks: place(marks),
};
export type PlaceName = keyof typeof PLACE;

/** Every file of the record but its backs, and those of its things. */
export const goAlong: readonly (readonly [PlaceName, PlaceName])[] = [
  ['front', 'seen'],
  ['papers', 'letters'],
  ['shots', 'snaps'],
  ['shots', 'views'],
];
export const takesFiles = (
  whenLeft: 'stop' | 'goOn',
  pairs = goAlong,
  button = { id: MAKE, label: 'Make a quillon', source: ZIB },
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: button.label,
  source: entity(button.source),
  target: {
    kind: 'files',
    button: button.id,
    files: pairs.map(([from, to]) => ({ from: PLACE[from], to: PLACE[to] })),
    whenLeft,
  },
});

/** "Settle" makes the quillon, and one yes takes a press back. */
export const steps: readonly object[] = [
  {
    kind: 'declareLifecycle',
    entity: entity(QUIL),
    initial: 'New',
    states: [{ label: 'New' }, { label: 'Called off' }],
    transitions: [
      { label: 'Call off', from: 'New', to: 'Called off', cancels: true },
    ],
  },
  {
    kind: 'addLinkedStep',
    entity: entity(ZIB),
    action: 'Settle',
    operation: MAKE,
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Undo this quillon',
    source: entity(ZIB),
    target: { kind: 'takeBack', press: MAKE },
  },
];
const places = [photos, papers, shots, pictures, letters, snaps, views].flat();
const house = (steps: readonly object[]) =>
  composeSteps(
    steps.map((step, at) => ({
      name: `step ${String(at + 1)}`,
      draft: () => step,
    })),
  );
export const filedHouse = (more: readonly object[] = []) =>
  house([...types, ...places, makeQuillon(), ...more]);
/** One press on a gaffle makes a quillon for each of its zibbets. */
export const filedGaffles = (more: readonly object[]) =>
  house([...types, ...places, ...gaffles, ...marks, ...more]);
