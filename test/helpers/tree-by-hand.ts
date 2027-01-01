/**
 * OPEN-MORE-1: a tree of records on a page, as the form of Customize adds it, and
 * the same change made by hand in each way that takes something else off that page
 * or puts the tree in its place. Each of them is a whole change that the program
 * itself can apply, so that nothing but the question of the real sign-in stops it.
 */
import assert from 'node:assert/strict';

import {
  TREE_NAME,
  treeSourceId,
} from '../../packages/canonical-model/src/record-tree-level-source.js';
import {
  customizationTargets,
  layoutCommand,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import {
  draftLayoutRevision,
  type LayoutIntent,
  type LayoutRevision,
} from '../../packages/customization/src/layout-revision.js';
import { TREE } from './record-tree-types.js';

/** The page of a record of this type, as whoever arranges it is shown it. */
export const pageOfType = (design: unknown, type: string): LayoutTarget => {
  const page = customizationTargets(design as never).layouts!.find(
    ({ body }) =>
      body.surfaceId === `northstar.app:surface.custom_${type}_detail` &&
      body.mode === 'detail',
  );
  assert.ok(page, `no page of ${type}`);
  return page;
};
export const treeOn = (page: LayoutTarget): LayoutRevision =>
  layoutCommand(page, {
    action: 'addPart',
    part: {
      entries: [
        {
          source: treeSourceId(TREE),
          show: 'tree',
          columns: [{ columnId: TREE_NAME }],
        },
      ],
    },
  });

type Place = Extract<LayoutIntent, { kind: 'placePart' }>;
/** This place on the page, under the ID of another part. */
const under = ({ part, ...place }: Place, id: string): Place => ({
  ...place,
  id,
  part: { ...part, id },
});

export function treesByHand(
  page: LayoutTarget,
): Readonly<Record<string, LayoutRevision>> {
  const intents = treeOn(page).edits.map(
    ({ expected, ...intent }): LayoutIntent => {
      void expected;
      return intent;
    },
  );
  const places = intents.filter((one) => one.kind === 'placePart');
  const tree = places.at(-1)!;
  const draft = (...all: LayoutIntent[]) => draftLayoutRevision(page, all);
  const twice = draft(...intents, under(tree, tree.id));
  const standing = page.body.parts?.[0];
  if (standing)
    return {
      'the tree over a part that stands there': draft(under(tree, standing.id)),
      'two trees under one ID': twice,
    };
  const [first] = places;
  assert.ok(first && first !== tree, 'nothing stands on this page by itself');
  const moved = JSON.stringify(intents.filter(({ kind }) => kind === 'move'));
  const still = places.find((one) => one !== tree && !moved.includes(one.id));
  assert.ok(still, 'every part is moved');
  const instead = (by: (one: Place) => readonly LayoutIntent[]) =>
    draft(...intents.flatMap((one) => (one === still ? by(still) : [one])));
  return {
    'every other part left out': draft(
      ...intents.filter((one) => one.kind === 'arrangeParts' || one === tree),
    ),
    'one part left out': instead(() => []),
    'one part written down in other words': instead((one) => [
      {
        ...one,
        part: { ...one.part, label: { ...one.part.label, text: 'X' } },
      },
    ]),
    'one part written down twice': instead((one) => [
      one,
      under(one, tree.id.replace(/.{12}$/u, '0'.repeat(12))),
    ]),
    'the tree over a part that was just written down': draft(
      ...intents.slice(0, -1),
      under(tree, still.id),
    ),
    'two trees under one ID': twice,
  };
}
