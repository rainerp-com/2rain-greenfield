// postgres-suite: postgres-910 (estimate 300 s)
/**
 * CHANGE-1: an earlier change ends from today, or stands in another
 * form from today, through Customize, the compiler, a go-live and a press, on
 * a record type that no code names, with records that are there already.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { id, type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const NOTE = id('field', 'zorble_note');
/** The change that is live and has this kind; the last one. */
const changeOf = async (company: Company, kind: string) => {
  const { activeChain } = await company.service.status();
  const found = activeChain.findLast((one) => one.kind === kind);
  assert.ok(found, kind);
  return found.patchId;
};
const finish = (asks?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [{ label: 'Done' }],
  transitions: [
    { label: 'Finish', from: 'Open', to: 'Done', ...(asks && { asks }) },
  ],
});
const ends = (of: string, more: Json = {}): Json => ({
  kind: 'declareLiveChange',
  of,
  ...more,
});
const LONG = { timeout: 1_200_000 };

test('an action that is live asks for one more value', LONG, () =>
  oneCompany('live-asks', async (a) => {
    await a.makeZorbles();
    const old = await a.add({ name: 'Old' });
    await a.ship(finish(), 'an action');
    // The field came after the action: the other form may name it all the same.
    await a.ship(field('Note'), 'a field');
    const action = await changeOf(a, 'extendLifecycle');
    await a.ship(ends(action, { instead: finish([NOTE]) }), 'it asks for more');
    // It has a box now; that it is filled in is the check of today's kinds.
    const other = await a.add({ name: 'Other' });
    assert.equal(await a.press(other, 'finish', {}), 'saved');
    await a.ship(
      {
        kind: 'guardMove',
        entity: ZORBLE,
        action: 'Finish',
        requires: { kind: 'textGiven', field: NOTE },
      },
      'it has to be filled in',
    );
    const without = await a.move(old, 'finish');
    console.log('# pressed without', without);
    assert.notEqual(without, 'saved');
    assert.equal(await a.press(old, 'finish', { note: 'said' }), 'saved');
    // The check ends from today, with nothing said of what it was about.
    await a.ship(ends(await changeOf(a, 'guardMove')), 'the check ends');
    const third = await a.add({ name: 'Third' });
    assert.equal(await a.move(third, 'finish'), 'saved');
  }),
);

test(
  'a rule ends with a later change behind it, and is added again',
  LONG,
  () =>
    oneCompany('live-rule', async (a) => {
      await a.makeZorbles();
      await a.ship(field('Note'), 'a field');
      const old = await a.add({ name: 'Old' });
      const target = (await a.service.targets()).validationTargets!.find(
        ({ entityId }) => entityId === ZORBLE,
      )!;
      const rule = literalValidationDraft(target, {
        fieldId: NOTE,
        check: 'maximumLength',
        limit: '3',
        message: 'Too long.',
      }) as unknown as Json;
      await a.ship(rule, 'a rule');
      assert.match(await a.edit(old, { note: 'long' }), /Too long/u);
      await a.ship(field('Later'), 'a later change');
      await a.ship(ends(await changeOf(a, 'addValidation')), 'the rule ends');
      assert.equal(await a.edit(old, { note: 'long', later: 'kept' }), 'saved');
      await a.ship(rule, 'the rule again');
      assert.match(await a.edit(old, { note: 'longer' }), /Too long/u);
      await a.takeBack();
      assert.equal(await a.edit(old, { note: 'longer' }), 'saved');
      // A field ends: it is put away with its value, and ends its ending.
      const later = (await a.service.status()).activeChain.findLast(
        ({ displayLabel }) => String(displayLabel).includes('Later'),
      )!;
      await a.ship(ends(later.patchId), 'the field ends');
      assert.notEqual(await a.edit(old, { later: 'x' }), 'saved');
      await a.ship(ends(await changeOf(a, 'declareLiveChange')), 'it is back');
      const values = JSON.stringify((await a.read(old)).values);
      assert.match(values, /kept/u, 'its value is not there any more');
    }),
);
