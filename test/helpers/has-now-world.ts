/**
 * HAS-NOW-1: the shipped application with two types an owner built.
 * Trailers stand Available or Out. A hire can book one, take one by its own
 * step, and is clocked on. "Drop" ends a hire without giving anything back;
 * "Write off" is the only way on for one that was lent.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import pg from 'pg';

import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  hasNow,
  type HasNow,
} from '../../packages/postgres-provider/src/who-has.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { edgesWorld, op } from './booking-edges-world.js';
import { manager, type World } from './booking-slot-ui-world.js';
import { timeWorld } from './time-clock-world.js';

type Patch = customization.CustomizationPatch;
export const TRAILER = 'custom_trailers';
export const HIRE = 'custom_hires';
const entity = (type: string) => `${NS}:entity.${type}`;

function changes(base: Readonly<Record<string, unknown>>): Patch[] {
  const more: Patch[] = [];
  const add = (...patches: unknown[]) => more.push(...(patches as Patch[]));
  const now = () => {
    const applied = customization.applyCustomizationPatches(base, more);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const type = (
    label: string,
    local: string,
    stages: readonly string[],
    moves: readonly (readonly [string, string, string, true?])[],
  ) =>
    add(
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to, cancels]) => ({
          label: action,
          from,
          to,
          ...(cancels ? { cancels } : {}),
        })),
      },
    );
  type(
    'Trailers',
    TRAILER,
    ['Available', 'Out'],
    [
      ['Hand out', 'Available', 'Out'],
      ['Lend out', 'Available', 'Out'],
      ['Take back', 'Out', 'Available'],
    ],
  );
  type(
    'Hires',
    HIRE,
    ['Open', 'On hire', 'Lent', 'Closed', 'Dropped', 'Called off'],
    [
      ['Close', 'Open', 'Closed'],
      ['Call off', 'Open', 'Called off', true],
      ['Start', 'Open', 'On hire'],
      ['End', 'On hire', 'Closed'],
      ['Drop', 'On hire', 'Dropped'],
      ['Lend', 'Open', 'Lent'],
      ['Write off', 'Lent', 'Dropped'],
    ],
  );
  add({
    kind: 'addLink',
    entity: entity(HIRE),
    label: 'Loader',
    target: entity(TRAILER),
    required: false,
  });
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  const slot = customization.draftBookingSlot(
    customization.bookableResourceTargets(now()),
    customization.bookingOwnerTargets(now()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(HIRE),
        resourceEntityId: entity(TRAILER),
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );
  add(resource, slot);
  // After the role: a type with a clock has two rights to change it, and the
  // role's form then asks which one is meant (BLOCK-GAPS, section 2).
  const time = customization.draftTimeEntries(
    now(),
    { entityId: entity(HIRE) },
    more,
  );
  add(...time);
  add(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(TRAILER),
        fieldId: `${NS}:derived_state_field.machine.${TRAILER}`,
        values: [`${NS}:state.${TRAILER}_out`],
      },
    }),
  );
  add(
    draftSlotExchange(slotExchangeTargets(now()), {
      action: 'allowExchange',
      slotId: (slot as { slotId: string }).slotId,
    }),
    ...(
      [
        ['Start', 'hand_out'],
        ['End', 'take_back'],
        ['Lend', 'lend_out'],
      ] as const
    ).map(([action, move]) => ({
      kind: 'addLinkedStep',
      entity: entity(HIRE),
      action,
      link: `${NS}:relation.${HIRE}_loader`,
      operation: op(`${TRAILER}_action_${move}`),
    })),
  );
  return more;
}

export async function hasNowWorld(name: string) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const applied = customization.applyCustomizationPatches(base, changes(base));
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  // Installed as the application's own release, as the time clock's world is.
  authored.package = base.package;
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as never,
    authored,
    customization.customPermissionBindings(authored),
  );
  const w = await edgesWorld(name, release);
  // The container of the edges world closes the database; the clock's hook
  // would come after it.
  const time = await timeWorld(name, release, {
    ...w.world,
    close: () => Promise.resolve(),
  } as World);
  await time.link(time.ana);
  await time.link(time.ben);
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  // The database's own hook runs first and ends these connections.
  for (const pool of [admin, time.admin]) pool.on('error', () => undefined);
  let next = 0;
  return {
    ...w,
    time,
    admin,
    trailer: async () =>
      (
        await w.world.create(
          TRAILER,
          { name: `Loader ${String((next += 1))}` },
          {},
        )
      ).recordId,
    hire: async (unit?: string) =>
      (
        await w.world.create(
          HIRE,
          { name: `Hire ${String((next += 1))}` },
          unit ? { loader: unit } : {},
        )
      ).recordId,
    /** What the one reader says of a record, as the serving login. */
    now: (type: string, recordId: string): Promise<HasNow> =>
      time.asRuntime('manager', (client, view) =>
        hasNow(client, view.release.releaseId, {
          entityId: entity(type),
          recordId,
        }),
      ),
    /** One of a hire's own actions that also moves the trailer. */
    step: async (hire: string, action: string) =>
      w.confirm(HIRE, action, await w.review(HIRE, hire, action)),
    /** The record's own page, as the manager opens it. */
    page: (type: string, recordId: string) =>
      w.world.runtime.entry.run(manager, async (view) => {
        const { queryGateway, operationGateway, operationMediation, whoHas } =
          w.world.runtime;
        const scope = `${NS}:parameter.${type}_get_legal_entity_scope`;
        const page = await renderSurfaceRuntimeWithData(
          view,
          `/?surface=${encodeURIComponent(`${NS}:surface.${type}_detail`)}&record=${recordId}&${encodeURIComponent(scope)}=${COMPANY}`,
          { queryGateway, operationGateway, operationMediation, whoHas },
        );
        return page.html;
      }),
    async close() {
      await admin.end();
      await time.close();
      await w.world.close();
    },
  };
}
export type HasNowWorld = Awaited<ReturnType<typeof hasNowWorld>>;
/** Who has it, as short words: which block, and which record. */
export const holders = (now: HasNow) =>
  now.who.map((one) => [one.source, one.holder.recordId]);
