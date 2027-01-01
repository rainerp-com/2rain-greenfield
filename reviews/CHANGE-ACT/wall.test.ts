/** READ-CHANGE-ACT, no database: the wall of the program, alone and in a set. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { everyKindOpened, holdsClosedPart, openedKinds, partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
const life = (more: object) => ({ kind: 'extendLifecycle', entity: 'e', states: [], transitions: [], ...more });
test('closed alone and in a set', () => {
  const opened = openedKinds(['extendLifecycle', 'changeSet', 'guardMove']);
  // The same without the part is open, so it is the part that shuts it.
  assert.equal(everyKindOpened({ kind: 'changeSet', patches: [life({ states: [{ label: 'C' }] }), life({ states: [{ label: 'D' }] })] } as never, opened as never), true);
  const parts = { asking: life({ asking: [{ action: 'Go', asks: [] }] }), mustFill: life({ transitions: [{ label: 'Go', from: 'A', to: 'B', mustFill: ['x'] }] }) };
  for (const [name, one] of Object.entries(parts)) for (const [how, change] of [['alone', one], ['set', { kind: 'changeSet', patches: [life({ states: [{ label: 'C' }] }), one] }]] as const) {
    console.log(`# ${name} ${how}:`, holdsClosedPart(one as never), partWaits(change, opened), everyKindOpened(change as never, opened as never));
    assert.ok(holdsClosedPart(one as never)); assert.equal(everyKindOpened(change as never, opened as never), false);
  }
});
