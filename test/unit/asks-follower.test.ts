/**
 * CHANGE-JOIN-1: an action that calls another record off is pressed with nobody
 * there to choose something. So it asks for no link, as it asks for no field: the
 * first record could not go back any more. On made-up types.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '@north-star/canonical-model';

import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  entity,
  followChain,
  followsAuthored,
  id,
  type Json,
  link,
  type,
} from '../helpers/record-follows-fixture.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const BIN = id('relation', 'test_bin');
const live = followsAuthored(followChain());
const said = (...changes: readonly Json[]): string => {
  const done = applyCustomizationPatches(
    live,
    changes.map((one) => {
      const parsed = parseCustomizationPatch(one);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
  if (done.status !== 'applied') return done.message;
  const authored = { ...(done.authored as Json), package: base.package };
  try {
    normalizeApplicationPackage(authored as never);
    rentalApplication(authored as never, customPermissionBindings(authored));
    return 'accepted';
  } catch (error) {
    return String((error as Error).message);
  }
};
const asking = (mustFill?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: entity('test'),
  states: [],
  transitions: [],
  asking: [{ action: 'Call off', asks: [BIN], ...(mustFill && { mustFill }) }],
});

test('an action that calls a follower off asks for no link', () => {
  const bin = [
    type('Bin', []),
    link('test', 'Bin', 'bin'),
    {
      kind: 'declareLinkLater',
      entity: entity('test'),
      links: [BIN],
      change: 'yes',
    },
  ];
  assert.equal(said(...bin), 'accepted');
  for (const must of [[BIN], undefined])
    assert.match(said(...bin, asking(must)), /asks for a value, waits/u);
});
