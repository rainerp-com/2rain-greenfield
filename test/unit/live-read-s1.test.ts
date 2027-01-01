/**
 * READ-CHANGE-1-S1, its three musts, without a database: a calculation that
 * fills in a value is not ended as if it held nothing; no right comes back by an
 * ending, whatever gave it; and what an ending left behind does not make a later
 * one say that there is nothing to end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { reproducesLiveChange } from '../../packages/customization/src/live-review.js';
import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import { opensRights } from '../../packages/customization/src/live-rights.js';
import { holdsOnLive } from '../../packages/customization/src/live-change.js';
import { DESIGN, same } from '../helpers/live-chance.js';
import { company, type LiveCompany } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  link,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const CLOSED = /is not open yet/u;
const last = (one: LiveCompany) => one.chain.at(-1)!.id;
const text = (stored: Uint8Array) => new TextDecoder().decode(stored);

test('a calculation that fills in a value holds money, and one that only checks does not', () => {
  const block = (sets: readonly Json[]) =>
    ({
      kind: 'saveLogicBlock',
      block: {
        logicBlockId: 'zorble-amount',
        label: 'Amount',
        description: 'x',
        inputs: [],
        outputs: [{ key: 'amount', label: 'Amount', type: 'integer' }],
        body: 'return { amount: 1 };',
        examples: [],
        uses: [{ entityId: ZORBLE, inputs: [], sets, guards: [] }],
      },
    }) as never;
  assert.ok(
    holdsOnLive(
      block([
        {
          port: 'amount',
          fieldId: id('field', 'zorble_amount'),
          when: 'always',
        },
      ]),
    ),
    'what it filled in stays as it was, and is booked so',
  );
  assert.equal(holdsOnLive(block([])), false);
});

test('what opens something for somebody is seen in the design, whatever kind wrote it', () => {
  const made = applyCustomizationPatches(DESIGN, [
    CustomizationPatchSchema.parse(type('Zorble', [])),
  ]);
  assert.ok(made.status === 'applied');
  const live = normalizeApplicationPackage(
    made.authored as never,
  ) as unknown as Json;
  const withRow = (table: string, row: Json) =>
    opensRights(
      live as never,
      {
        ...live,
        [table]: [...((live[table] ?? []) as Json[]), row],
      } as never,
    );
  const sort = (visibility: string) => ({
    categoryId: 'northstar.app:category.custom_zorble_evidence',
    label: 'Evidence',
    visibility,
  });
  // To send a paper by email; files that customers see.
  assert.match(
    withRow('documentEmails', { entityId: ZORBLE }) ?? 'nothing',
    CLOSED,
  );
  assert.match(
    withRow('documentCategories', sort('customer')) ?? 'nothing',
    CLOSED,
  );
  assert.equal(withRow('documentCategories', sort('internal')), null);
  // To write in a work log: a right on a type that was there all along.
  const right = (of: string) => ({
    permissionId: 'northstar.app:permission.custom_zorble_log_write',
    label: 'Add to work logs',
    resource: { targetId: of },
  });
  assert.match(withRow('permissions', right(ZORBLE)) ?? 'nothing', CLOSED);
  // One of a type that comes back with it is that type's own.
  assert.equal(withRow('permissions', right(entity('other'))), null);
});

test('a link that may be changed later ends, and is not opened again', () => {
  const one = company(DESIGN);
  one.ship(type('Zorble', []));
  one.ship(type('Shelf', []));
  one.ship(link('zorble', 'Shelf', 'shelf'));
  const later = one.ship({
    kind: 'declareLinkLater',
    entity: ZORBLE,
    links: [id('relation', 'zorble_shelf')],
    change: 'yes',
  });
  assert.equal(one.ends(later), 'live');
  assert.match(one.ends(last(one)), CLOSED);
});

test('after a number series ended, a change that a later one wrote over still ends', () => {
  const one = company(DESIGN);
  one.ship(type('Zorble', [{ label: 'Day', type: 'date' }]));
  const late = (days: string): Json => ({
    kind: 'declareFarDates',
    entity: ZORBLE,
    days,
  });
  const series = one.ship({
    kind: 'declareNumbering',
    entity: ZORBLE,
    label: 'Ticket',
    prefix: 'Q',
    start: '0007',
  });
  assert.equal(one.ends(series), 'live');
  const first = one.ship(late('31'));
  one.ship(late('41'));
  assert.equal(one.ends(first), 'live');
  same('our next version', text(one.upgraded()), text(one.stored()));
});

test('review works out the ending again, including what does not change the release', async () => {
  const a = company(DESIGN);
  const look = (accent: string) => ({
    kind: 'declareCompanyLook',
    accent,
    ground: 'white',
    corners: 'soft',
    rows: 'comfortable',
    mode: 'device',
  });
  const of = a.ship(look('teal'));
  const parent = parseNormalizedApplicationPackageJson(a.stored());
  const request = { kind: 'declareLiveChange', of, instead: look('plum') };
  const stored = a.drafted(request);
  assert.ok(typeof stored !== 'string' && stored.kind === 'declareLiveChange');
  assert.ok(stored.names && stored.difference);
  const verify = (change: LiveChange) =>
    reproducesLiveChange(change, parent, async (sent) => {
      assert.deepEqual(sent, request, 'a stored answer became an input');
      const made = a.drafted(sent);
      return typeof made !== 'string' && made.kind === 'declareLiveChange'
        ? made
        : null;
    });
  assert.equal(await verify(stored), true);
  assert.equal(
    await verify({ ...stored, names: { ...stored.names, of: 'Other change' } }),
    false,
    'review trusted an unverified description',
  );
  assert.equal(await verify({ ...stored, with: [{ of, member: 0 }] }), false);
  assert.equal(
    await verify({ ...stored, leaves: [{ member: 0, change: look('plum') }] }),
    false,
  );
  assert.equal(await verify({ ...stored, difference: [] }), false);
  assert.equal(
    await reproducesLiveChange(stored, parent, async () => null),
    false,
  );
});
