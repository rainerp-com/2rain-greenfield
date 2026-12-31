/**
 * CHANGE-1 (TRIAL): what hurts when an earlier change ends, or is given another
 * form, with others live behind it. On a record type that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  authoredOfStored,
  CustomizationPatchSchema,
  customizationTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  endedAsAnswers,
  withLiveEdits,
} from '../../packages/customization/src/live-change.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';

type LiveChange = Extract<CustomizationPatch, { kind: 'declareLiveChange' }>;
const ZORBLE = entity('zorble');
const NOTE = id('field', 'zorble_note');
const store = (design: Json) =>
  new TextEncoder().encode(
    canonicalizeNormalized(normalizeApplicationPackage(design)),
  );

/** A company, its stored designs, and Customize without its database. */
function company() {
  const chain: {
    id: string;
    change: CustomizationPatch;
    before: Uint8Array;
    after: Uint8Array;
  }[] = [];
  let live: Uint8Array = store(firstPartyAuthored as Json);
  const changes = () => chain.map(({ change }) => change);
  const save = (sent: unknown): string => {
    let change = CustomizationPatchSchema.parse(sent);
    if (change.kind === 'declareLiveChange') {
      const { of } = change;
      const at = chain.findIndex((one) => one.id === of);
      const ends = withLiveEdits(change, {
        before: authoredOfStored(chain[at]!.before),
        after: authoredOfStored(chain[at]!.after),
        live: authoredOfStored(live),
        change: chain[at]!.change,
        history: changes().slice(0, at),
        since: changes().filter(
          (one): one is LiveChange =>
            one.kind === 'declareLiveChange' && one.of === of,
        ),
      });
      if (typeof ends === 'string') return ends;
      change = ends;
    }
    const made = applyCustomizationPatches(
      authoredOfStored(live),
      [...changes(), change],
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      false,
      chain.length,
    );
    if (made.status !== 'applied') return made.message;
    if (change.kind === 'declareLiveChange')
      putAway(
        made.authored,
        authoredOfStored(live),
        JSON.parse(new TextDecoder().decode(live)) as Json,
        change.old !== undefined,
      );
    let after: Uint8Array;
    try {
      after = store(made.authored);
    } catch (error) {
      return `stops: ${String((error as Error).message)}`;
    }
    chain.push({ id: randomUUID(), change, before: live, after });
    live = after;
    return 'live';
  };
  return {
    chain,
    save,
    ship: (sent: unknown) => {
      const said = save(sent);
      assert.equal(said, 'live');
      return chain.at(-1)!.id;
    },
    ends: (of: string, more: Json = {}) =>
      save({ kind: 'declareLiveChange', of, ...more }),
    design: () => authoredOfStored(live),
    rows: (table: string) => (authoredOfStored(live)[table] ?? []) as Json[],
  };
}
const field = (label: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text' },
});
const finish = (label = 'Finish', asks?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [{ label, from: 'Open', to: 'Done', ...(asks && { asks }) }],
});
const rule = (design: Json, limit: string, fieldId = NOTE) =>
  literalValidationDraft(
    customizationTargets(
      normalizeApplicationPackage(design) as never,
    ).validationTargets!.find(({ entityId }) => entityId === ZORBLE)!,
    { fieldId, check: 'maximumLength', limit, message: 'Too long.' },
  );
function zorbles() {
  const one = company();
  one.ship(type('Zorble', []));
  one.ship(
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }, { label: 'Done' }],
      [{ label: 'Close', from: 'Open', to: 'Closed' }],
    ),
  );
  return one;
}

test('an action does not end while a later check stands on it, and does once that ended', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const action = one.ship(finish());
  const check = one.ship({
    kind: 'guardMove',
    entity: ZORBLE,
    action: 'Finish',
    requires: { kind: 'textGiven', field: NOTE },
  });
  const said = one.ends(action);
  assert.match(said, /^A later change stands on what this one takes off/u);
  assert.equal(one.ends(check), 'live');
  assert.equal(one.ends(action), 'live');
  assert.ok(!JSON.stringify(one.design()).includes('action_finish'));
});

test('a field does not end while a later rule names it, and its ending ends', () => {
  const one = zorbles();
  const note = one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  const said = one.ends(note);
  assert.match(said, /still names what this takes off: Too long\./u);
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(note), 'live');
  const is = () =>
    one.rows('fields').find(({ fieldId }) => fieldId === NOTE)?.lifecycle;
  assert.equal(is(), 'retired');
  one.ship(field('Later'));
  assert.equal(one.ends(one.chain.at(-2)!.id), 'live');
  assert.equal(is() ?? 'active', 'active');
});

test('what was changed ends whole, and what a later change wrote stands', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const before = store(one.design());
  const action = one.ship(finish());
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  assert.match(JSON.stringify(one.rows('stateMachines')), /argumentFields/u);
  assert.equal(one.ends(action), 'live');
  assert.ok(Buffer.from(store(one.design())).equals(before));
});

test('on a newer version of ours an ended change is one that was left out', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  const action = one.ship(finish());
  one.ship(field('Later'));
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  const plain = one.chain.filter(
    ({ change }) => change.kind !== 'declareLiveChange',
  );
  const answers = endedAsAnswers(one.chain.map(({ change }) => change));
  const made = replayCustomizationPatches(
    firstPartyAuthored as Json,
    plain.map(({ change }) => change),
    plain.map(({ id: patchId }, index) => ({
      patchId,
      differentBase: true,
      ...(index === 0 && { parent: firstPartyAuthored as Json }),
    })),
    undefined,
    { live: answers, all: answers },
  );
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 600));
  const live = one.design();
  assert.equal(
    new TextDecoder().decode(store(made.authored)),
    new TextDecoder().decode(store(live)),
  );
});

test('what holds money or stock is not ended until it says what stays of it', () => {
  const { change } = JSON.parse(
    readFileSync('test/fixtures/change-kinds.json', 'utf8'),
  ).declareLineStock as { change: unknown };
  const design = authoredOfStored(store(firstPartyAuthored as Json));
  const said = withLiveEdits(
    { kind: 'declareLiveChange', of: randomUUID() },
    {
      before: design,
      after: design,
      live: design,
      change: CustomizationPatchSchema.parse(change),
      history: [],
    },
  );
  assert.match(
    String(said),
    /holds money, stock or a signature\. What stays of it/u,
  );
});
