import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  authoredFromStored,
  CUSTOMIZATION_PATCH_KINDS,
  parseCustomizationPatch,
  preparePatchForRecording,
  recordsAsStored,
  withEngineButtons,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { fillMember } from '../helpers/bom-fill-fixture.js';
import { docgenTypes, raiseRepairOrder } from '../helpers/docgen-fixture.js';
import { lineStockMember } from '../helpers/line-stock-fixture.js';
import { placed } from '../helpers/place-plan-fixture.js';
import { entity, link, shoreTypes } from '../helpers/record-tree-types.js';

const parse = (input: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: CustomizationPatch }).patch;
};
const f = (local: string) => 'northstar.app:field.' + local;
/** One member of every kind to which recording adds something. */
const RECORDED: readonly Record<string, unknown>[] = [
  fillMember(),
  lineStockMember(),
  raiseRepairOrder(),
  {
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: 'northstar.app:rate_plan.daily', version: '1' },
    billedType: 'northstar.app:entity.agreement',
    roles: {
      customer: f('agreement_customer'),
      currency: f('agreement_currency'),
      start: f('agreement_start'),
      end: f('agreement_end'),
      zone: 'America/Edmonton',
    },
    source: { kind: 'agreedInterval' },
  },
  {
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    field: { type: 'text', label: 'Dock note' },
  },
  docgenTypes().patches[0]!,
];
const NONE = {} as never;

test('each kind that recording completes comes back to the same bytes, alone and in a set', () => {
  const members = RECORDED.map((member) =>
    preparePatchForRecording(parse(member)),
  );
  for (const [index, stored] of [
    ...members,
    { kind: 'changeSet', patches: members } as CustomizationPatch,
  ].entries()) {
    const authored = authoredFromStored(stored);
    assert.ok(authored);
    assert.ok(!JSON.stringify(authored).includes('"ids"'), String(index));
    assert.ok(recordsAsStored(authored, stored, undefined, NONE), stored.kind);
    if (index < members.length)
      assert.equal(
        canonicalize(stored) === canonicalize(parse(RECORDED[index])),
        false,
        stored.kind + ' is not completed by recording: take it off this list',
      );
  }
});

test('an ID somebody wrote by hand never comes back as the stored bytes', () => {
  for (const member of RECORDED.slice(0, 4)) {
    const stored = preparePatchForRecording(parse(member));
    const ids = (stored as unknown as { ids: Record<string, string> }).ids;
    const [name] = Object.keys(ids);
    const forged = {
      ...stored,
      ids: { ...ids, [name!]: ids[name!] + '_x' },
    } as unknown as CustomizationPatch;
    for (const change of [
      forged,
      { kind: 'changeSet', patches: [forged] } as unknown as CustomizationPatch,
    ])
      assert.equal(
        recordsAsStored(authoredFromStored(change)!, change, undefined, NONE),
        false,
        'a hand-written server ID was accepted: ' + stored.kind,
      );
  }
});

test('a set that carries a sharing choice or its report is not rebuilt here', () => {
  for (const part of ['reuse', 'reuseReport'])
    assert.equal(
      authoredFromStored({
        kind: 'changeSet',
        patches: [],
        [part]: [],
      } as unknown as CustomizationPatch),
      undefined,
    );
});

test('no openable kind is recorded with an ID this rebuild does not know', () => {
  // The kinds whose authored form refuses `ids`; a new one joins RECORDED.
  const known = ['bindRatePlan', 'declareDocumentGeneration'].concat([
    'declareLineFill',
    'declareLineStock',
  ]);
  const withIds = CUSTOMIZATION_PATCH_KINDS.filter((kind) => {
    const parsed = parseCustomizationPatch({ kind, ids: 'x' });
    return (
      parsed.status === 'invalid' &&
      parsed.issues.some((issue) => /^ids\b/u.test(issue))
    );
  });
  assert.deepEqual(
    withIds
      .filter((kind) =>
        [...STAFF_KINDS_OPENABLE, ...STAFF_KINDS_AFTER_OWN_REVIEW].includes(
          kind,
        ),
      )
      .sort(),
    known,
  );
});

// OPEN-MORE-1: a button over two links was stored in the order they were added
// and worked out again in the order of the design's stored form, so the staff
// worker refused it as NOT_REPRODUCIBLE and nobody could send it.
test('a button over several actions comes out the same, in whatever order the design holds them', () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const live = placed(
    shipped,
    shoreTypes().filter(({ kind }) => kind !== 'declareLinkLater'),
  );
  const member = {
    kind: 'declareLinkLater',
    entity: entity('nook'),
    links: [link('nook_in_nook'), link('nook_in_cabin')],
    change: 'yes',
  };
  const candidate = placed(live, [member]);
  const operations = candidate.operations as { operationId: string }[];
  const buttons = [operations, operations.toReversed()].map(
    (held) =>
      (
        withEngineButtons(
          parse(member),
          live as never,
          { ...candidate, operations: held } as never,
        ) as { buttons?: { target: { operationIds: string[] } }[] }
      ).buttons,
  );
  assert.equal(buttons[0]?.[0]?.target.operationIds.length, 2);
  assert.deepEqual(buttons[0], buttons[1]);
});
