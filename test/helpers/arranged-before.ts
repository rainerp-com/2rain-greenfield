/**
 * HAND-SCREENS-1: a record page as a company arranged it while its notices were
 * still drawn by hand: the change such a company stored, with the member
 * `page/notices` that no change of today writes.
 */
import assert from 'node:assert/strict';

import {
  layoutDigest,
  NOTICES_MEMBER,
} from '../../packages/canonical-model/src/index.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { layoutOf } from './fill-form-fixture.js';

const MADE_UP = {
  sourceId: 'reed.made_up:source.any',
  label: 'Anything',
  columns: [{ columnId: 'any', label: 'Any' }],
};

export function arrangedBefore(authored: unknown, surfaceId: string) {
  const target = layoutOf(authored, surfaceId, 'detail');
  assert.ok(!target.body.parts, 'nobody arranged this page yet');
  const { edits, ...patch } = layoutCommand(
    // Only the arranging of this change is kept, so what it places is made up.
    { ...target, known: { sources: [MADE_UP], values: [] } as never },
    {
      action: 'addPart',
      part: {
        label: 'Its name',
        entries: [
          {
            source: MADE_UP.sourceId,
            show: 'figures',
            columns: [{ columnId: 'any' }],
          },
        ],
      },
    },
  );
  const [arrange] = edits;
  assert.ok(arrange?.kind === 'arrangeParts');
  const members = [NOTICES_MEMBER, ...arrange.members];
  return {
    ...patch,
    edits: [{ ...arrange, members }],
    resultLayoutDigest: layoutDigest({
      ...target.body,
      parts: [],
      order: [...target.body.order, ...members],
    }),
  };
}
