/**
 * UNIT-EXCHANGE-1: `addBookingSlotTasks` with `exchange` lets the booked record
 * of a tracked role be changed for another one. The form, the drafter and the
 * approver's text share one catalog and one sentence.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { BOOKING_EXCHANGE_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { byNameOnlyPermissions } from '../../packages/canonical-model/src/permission-by-name.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftSlotExchange,
  draftSlotStock,
  slotExchangeIds,
  slotExchangeSentence,
  slotExchangeTargets,
  slotStockTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import type { Authored } from '../helpers/open-item-fixture.js';

const ns = 'northstar.app:';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const [visit, tool] = ['custom_visit', 'custom_tool'].map(
  (local) => `${ns}entity.${local}`,
) as [string, string];
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = slotExchangeIds(SLOT);

const record = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
});
const attempt = (chain: readonly unknown[]) =>
  applyCustomizationPatches(
    base,
    chain as CustomizationPatch[],
    undefined,
    true,
  );
const apply = (chain: readonly unknown[]): Authored => {
  const result = attempt(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 500));
  return (result as { authored: Authored }).authored;
};
const role = (
  chain: readonly unknown[],
  fulfilment: 'tracked' | 'scheduled',
) => {
  const app = apply(chain) as never;
  const resources = bookableResourceTargets(app);
  const declared = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: tool },
  });
  return [
    ...chain,
    declared,
    draftBookingSlot(
      resources,
      bookingOwnerTargets(app),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: visit,
          resourceEntityId: tool,
          role: 'tool',
          roleLabel: 'Tool',
          fulfilment,
        },
      },
      [declared],
    ),
  ];
};
const links = [
  ['Stock item', 'item'],
  ['Kept at', 'location'],
  ['Out at', 'location'],
].map(([label, target]) => ({
  kind: 'addLink',
  entity: tool,
  label,
  target: `${ns}entity.${target}`,
  required: true,
}));
const types = [record('Tool'), ...links, record('Visit')];
const tracked = role(types, 'tracked');
const allow = (chain: readonly unknown[]) => [
  ...chain,
  draftSlotExchange(slotExchangeTargets(apply(chain)), {
    action: 'allowExchange',
    slotId: SLOT,
  }),
];
const stop = (chain: readonly unknown[]) => [
  ...chain,
  draftSlotExchange(slotExchangeTargets(apply(chain)), {
    action: 'stopExchange',
    slotId: SLOT,
  }),
];
const stock = (
  chain: readonly unknown[],
  action: 'linkStock' | 'unlinkStock' = 'linkStock',
) => {
  const at = (name: string) => `${ns}relation.custom_tool_${name}`;
  return [
    ...chain,
    ...draftSlotStock(
      slotStockTargets(apply(chain)),
      action === 'unlinkStock'
        ? { action, slotId: SLOT }
        : {
            action,
            slotId: SLOT,
            item: at('stock_item'),
            location: at('kept_at'),
            outLocation: at('out_at'),
          },
    ),
  ];
};
const op = (app: Authored, id = IDS.operationId): Authored =>
  (app.operations as Authored[]).find((o) => o.operationId === id)!;
const page = (app: Authored): Authored[] =>
  (app.surfaces as Authored[]).find(
    (s) => s.surfaceId === `${ns}surface.custom_visit_detail`,
  )!.composition.actions;
const release = (app: Authored) => {
  const authored = { ...app, package: base.package };
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
};

test('allowing the exchange adds one Task, one operation and one right nobody gets by default, and compiles', () => {
  const app = apply(allow(tracked));
  const start = op(app, `${ns}operation.custom_visit_tool_start`);
  assert.deepEqual(op(app).booking, { ...start.booking, operation: 'swap' });
  assert.equal(op(app).confirmation, 'humanRequired');
  assert.equal(op(app).permission.targetId, IDS.permissionId);
  assert.notEqual(op(app).permission.targetId, start.permission.targetId);
  assert.ok(byNameOnlyPermissions(app as never).has(IDS.permissionId));
  assert.equal(page(app).at(-1)!.label, 'Exchange Tool');
  assert.ok(release(app));
});

test('nothing else of the design changes, and a design without it keeps its bytes', () => {
  const [before, after] = [apply(tracked), apply(allow(tracked))];
  for (const key of ['operations', 'permissions']) {
    const id = key === 'operations' ? 'operationId' : 'permissionId';
    const mine = Object.values(IDS);
    assert.deepEqual(
      (after[key] as Authored[]).filter((r) => !mine.includes(r[id])),
      before[key],
    );
  }
  assert.deepEqual(page(after).slice(0, -1), page(before));
  assert.deepEqual(after.entities, before.entities);
  assert.deepEqual(after.queries, before.queries);
});

test('it moves stock exactly when its role does, whichever was chosen first', () => {
  const first = apply(stock(allow(tracked)));
  const last = apply(allow(stock(tracked)));
  for (const app of [first, last]) {
    assert.ok(op(app).booking.stock);
    assert.deepEqual(
      op(app).booking.stock,
      op(app, `${ns}operation.custom_visit_tool_start`).booking.stock,
    );
    // A runtime that would send the booking alone must not read it.
    const compiled = JSON.stringify(release(app));
    assert.ok(
      compiled.includes(
        `"minimumVersion":${String(BOOKING_EXCHANGE_OPERATION_READER)}`,
      ),
    );
  }
  assert.ok(BOOKING_EXCHANGE_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const unlinked = apply(stock(stock(allow(tracked)), 'unlinkStock'));
  assert.equal(op(unlinked).booking.stock, undefined);
});

test('taken off, the Task goes; allowed again, the same IDs come back', () => {
  const off = apply(stop(allow(tracked)));
  assert.equal(op(off).lifecycle, 'retired');
  assert.ok(!page(off).some((a) => a.actionId === IDS.taskId));
  assert.ok(release(off));
  const again = apply(allow(stop(allow(tracked))));
  assert.notEqual(op(again).lifecycle, 'retired');
  assert.equal(page(again).filter((a) => a.actionId === IDS.taskId).length, 1);
  assert.equal(
    (again.permissions as Authored[]).filter(
      (p) => p.permissionId === IDS.permissionId,
    ).length,
    1,
  );
});

test('what cannot be exchanged is refused in words', () => {
  const scheduled = apply(role(types, 'scheduled'));
  assert.deepEqual(slotExchangeTargets(scheduled), []);
  assert.throws(
    () => draftSlotExchange([], { action: 'allowExchange', slotId: SLOT }),
    /No booking role tracks hand-over and return yet/u,
  );
  const allowed = slotExchangeTargets(apply(allow(tracked)));
  assert.throws(
    () => draftSlotExchange(allowed, { action: 'allowExchange', slotId: SLOT }),
    /can already be exchanged/u,
  );
  assert.throws(
    () =>
      draftSlotExchange(slotExchangeTargets(apply(tracked)), {
        action: 'stopExchange',
        slotId: SLOT,
      }),
    /cannot be exchanged today/u,
  );
  // The member itself is refused twice too, for any door.
  const twice = [...allow(tracked), allow(tracked).at(-1)];
  const result = attempt(twice);
  assert.notEqual(result.status, 'applied');
  assert.match(
    (result as { message: string }).message,
    /can already be exchanged/u,
  );
});

test('the sentence says what changes, what does not and who gets the right', () => {
  const [plain] = slotExchangeTargets(apply(tracked));
  const [moves] = slotExchangeTargets(apply(stock(tracked)));
  assert.match(slotExchangeSentence(plain!), /given by name only/u);
  assert.match(slotExchangeSentence(plain!), /price .* do not change/u);
  assert.doesNotMatch(slotExchangeSentence(plain!), /in stock/u);
  assert.match(slotExchangeSentence(moves!), /both or neither/u);
  assert.equal(
    changeMemberTitle(allow(tracked).at(-1) as never),
    'Lets a booked record be exchanged for another',
  );
});
