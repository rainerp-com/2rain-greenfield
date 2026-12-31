/**
 * MOVE-IN-BOOKS-1 (b): a company whose Equipment is booked by a Visit and is
 * stock, made by Customize's own drafts: its three links are required, what was
 * recorded can be put right, and the place it is kept at may be changed later.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  applyCustomizationPatches,
  withEngineButtons,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftSlotStock,
  slotStockTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { corrector } from './hire-correct-world.js';
import { placedButton, pressOnPage } from './engine-press.js';
import type { Authored } from './open-item-fixture.js';
import { transfers } from './transfer-books.js';
import { unitStockWorld } from './unit-stock-world.js';

const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
const unit = id('entity', 'custom_equipment');
const visit = id('entity', 'custom_visit');
const link = (name: string) => id('relation', `custom_equipment_${name}`);
export const PLACE = link('available_at');
export const CHANGE = id(
  'operation',
  'custom_equipment_available_at_change_place',
);

/** The drafts, one after the other; `changes` false: the place stays fixed. */
export function keptAtDesign(
  changes = true,
  /** Changes of the design after those. */
  more: readonly ((authored: Authored) => unknown)[] = [],
) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  const chain: CustomizationPatch[] = [];
  const apply = (more: readonly unknown[]): Authored => {
    chain.push(...(more as CustomizationPatch[]));
    const result = applyCustomizationPatches(base, chain, undefined, true);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return (result as { authored: Authored }).authored;
  };
  const type = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  });
  let app = apply([
    type('Equipment'),
    ...[
      ['Stock item', 'item'],
      ['Available at', 'location'],
      ['Out at', 'location'],
    ].map(([label, target]) => ({
      kind: 'addLink',
      entity: unit,
      label,
      target: id('entity', target!),
      required: true,
    })),
    type('Visit'),
  ]);
  const resources = bookableResourceTargets(app as never);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: unit },
  });
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(app as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visit,
        resourceEntityId: unit,
        role: 'equipment',
        roleLabel: 'Equipment',
        fulfilment: 'tracked',
        maxBackdateDays: 5,
      },
    },
    [resource],
  );
  app = apply([resource, slot]);
  app = apply([
    draftSlotCorrections(slotCorrectionsTargets(app), {
      action: 'allowCorrections',
      slotId: slot.slotId,
    }),
  ]);
  const stocked = draftSlotStock(slotStockTargets(app), {
    action: 'linkStock',
    slotId: slot.slotId,
    item: link('stock_item'),
    location: PLACE,
    outLocation: link('out_at'),
    ...(changes && { placeChanges: true as const }),
  });
  // The button the change brings, written into it as Save does.
  const next = apply(stocked);
  chain.splice(-stocked.length);
  app = apply(stocked.map((one) => withEngineButtons(one, app, next)));
  for (const change of more) app = apply([change(app)]);
  return { ...app, package: base.package } as Authored;
}
export const keptAtRelease = (
  changes = true,
  more?: Parameters<typeof keptAtDesign>[1],
) => {
  const authored = keptAtDesign(changes, more);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
};

export async function withKeptAt(
  name: string,
  run: (w: Awaited<ReturnType<typeof keptAt>>) => Promise<void>,
  more?: Parameters<typeof keptAtDesign>[1],
) {
  await withAgentWorlds(name, async (worlds) => {
    const world = await worlds.fresh(name, keptAtRelease(true, more));
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      await run(await keptAt(world, admin));
    } finally {
      await admin.end();
      await world.close();
    }
  });
}

async function keptAt(world: AgentWorld, admin: pg.Pool) {
  const u = await unitStockWorld(world, admin, {
    role: 'equipment',
    values: {},
  });
  const draft = transfers({ world, ns: `${NS}:` } as never);
  const { correct } = corrector(world, 'custom_visit', 'equipment');
  const post = async (step: { recordId: string }) => {
    const done = await world.invoke('inventory_transaction_post', {
      recordId: step.recordId,
      expectedRevision: 1,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const item = async (tracking?: 'batch' | 'unit') => {
    const recordId = randomUUID();
    const made = await world.invoke('item_create', {
      recordId,
      relations: {},
      values: {
        [id('field', 'item_sku')]: `S-${recordId.slice(0, 8)}`,
        [id('field', 'item_name')]: 'Pump',
        [id('field', 'item_base_unit')]: 'EA',
        ...(tracking && {
          [id('field', 'item_tracking')]: id(
            'option',
            `item_tracking_${tracking}`,
          ),
        }),
      },
    });
    assert.equal(made.outcome, 'succeeded');
    return recordId;
  };
  /** So many pieces of an item found at a place, under a number if it has one. */
  const found = async (
    of: string,
    at: string,
    quantity: string,
    number?: string,
  ) => {
    const recordId = randomUUID();
    const now = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        recorded_at: now,
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: id('option', 'inventory_transaction_state_draft'),
        effective_at: now,
        reason_code: 'SETUP',
        reason_narrative: 'Found',
        type: id('option', 'inventory_transaction_type_adjustment'),
      },
      {},
      recordId,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: of,
        [quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']: at,
        line_number: '1',
        quantity,
        unit_id: 'EA',
        ...(number && { tracking_number: number }),
      },
      { transaction: recordId },
    );
    await post({ recordId });
  };
  const equipment = async (
    name: string,
    of: string,
    from: string,
    out: string,
  ) =>
    (
      await world.create(
        'custom_equipment',
        { name },
        { stock_item: of, available_at: from, out_at: out },
      )
    ).recordId;
  /** Two yards, a place for what is out, and `count` units of an item with
   * their pieces in the first yard. */
  const yard = async (count: number, tracking?: 'batch' | 'unit') => {
    const [main, second, out] = [
      await u.location('Main'),
      await u.location('Second'),
      await u.location('Out'),
    ];
    const of = await item(tracking);
    const units: string[] = [];
    const numbers = Array.from({ length: count }, (_, i) =>
      tracking === 'unit' ? `N-${of.slice(0, 4)}-${String(i)}` : 'LOT-1',
    );
    for (const number of numbers)
      units.push(
        await equipment(tracking ? number : `P-${number}`, of, main, out),
      );
    if (tracking)
      for (const number of numbers) await found(of, main, '1', number);
    else if (count) await found(of, main, String(count));
    const at = async () => [
      await u.onHand(main, of),
      await u.onHand(second, of),
      await u.onHand(out, of),
    ];
    const transferDraft = (from: string, to: string, number?: string) =>
      draft([{ item: of, from, to, ...(number && { number }) }]);
    return {
      main,
      second,
      out,
      item: of,
      units,
      numbers,
      at,
      transferDraft,
      transfer: async (from: string, to: string, number?: string) =>
        post(await transferDraft(from, to, number)),
    };
  };
  const change = async (
    recordId: string,
    target: string | null,
    company: string | undefined = COMPANY,
  ) => {
    const input = {
      recordId,
      expectedRevision: (await world.read('custom_equipment', recordId))
        .revision,
      target,
    };
    const { entry, operationGateway, operationMediation } = world.runtime;
    return entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: CHANGE,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: operationMediation.issueConfirmationGrant(
              view,
              CHANGE,
              input,
            ),
          },
          operationMediation.issueInvocation(view, 'UI', company),
        ),
    );
  };
  const keptAtOf = async (recordId: string) => {
    const relation = u.storage.relations.find((r) => r.relationId === PLACE)!;
    const { rows } = await admin.query<{ place: string }>(
      `SELECT ${pg.escapeIdentifier(relation.relationColumn.physicalName)}::text AS place FROM ${u.table('custom_equipment')} WHERE record_id=$1`,
      [recordId],
    );
    return rows[0]!.place;
  };
  /** The record's own page, read and pressed as a browser does it. */
  const pageOf = (recordId: string) => {
    const url = new URL('http://app.test/');
    url.searchParams.set('surface', id('surface', 'custom_equipment_detail'));
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      id('parameter', 'custom_equipment_get_legal_entity_scope'),
      COMPANY,
    );
    const path = url.pathname + url.search;
    url.searchParams.set('surface', id('surface', 'custom_equipment_form'));
    const form = url.pathname + url.search;
    const as = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const post = (form: Record<string, string>) =>
      world.runtime.entry.run(as, (view) =>
        submitSurfaceRuntimeIntent(view, path, form, world.runtime as never),
      );
    const shown = async (at: string) =>
      (
        await world.runtime.entry.run(as, (view) =>
          renderSurfaceRuntimeWithData(view, at, world.runtime as never),
        )
      ).html;
    return {
      page: () => shown(path),
      editForm: () => shown(form),
      /** Reviewed, then confirmed: the last answer, and what was asked. */
      choose: async (newPlace: string) => {
        const { asked, done } = await pressOnPage(
          async (form) => {
            const { statusCode, html } = await post(form);
            return { status: statusCode, html };
          },
          placedButton('changeLink', 'custom_equipment', 'detail'),
          { link: PLACE, to: newPlace },
        );
        return [done.status, done.html, asked.html] as const;
      },
    };
  };
  return {
    pageOf,
    ...u,
    world,
    admin,
    post,
    found,
    equipment,
    yard,
    change,
    keptAtOf,
    correct,
  };
}
