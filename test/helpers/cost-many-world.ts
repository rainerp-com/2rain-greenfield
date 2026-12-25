/**
 * COST-MANY-1: Units and Lets that collect cost; a let books a unit and may
 * name it in a link that can stay empty. A test adds its own types to it.
 * Every name is an example; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type pg from 'pg';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  CustomizationPatchSchema,
  draftBookableResource,
  draftBookingSlot,
  draftLinkedDocument,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { interval, run, type World } from './booking-slot-ui-world.js';

type Row = Record<string, unknown>;
export const entity = (local: string) => `${NS}:entity.custom_${local}`;
export const RENTED_UNIT = `${NS}:relation.custom_lets_rented_unit`;

export function letsRelease(
  more: {
    readonly types?: readonly string[];
    /** Optional links: from, label, to. */
    readonly links?: readonly (readonly [string, string, string])[];
    readonly costs?: readonly string[];
    readonly books?: readonly string[];
    /** Types with lines and a button that bills them. */
    readonly billed?: readonly string[];
  } = {},
) {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const chain: unknown[] = ['Units', 'Lets', ...(more.types ?? [])].map(
    (label) => ({
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
  );
  const apply = () => {
    const result = applyCustomizationPatches(
      base,
      chain as CustomizationPatch[],
      undefined,
      true,
    );
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 600),
    );
    return (result as unknown as { authored: Row }).authored;
  };
  for (const label of more.billed ?? []) {
    const change = draftLinkedDocument(
      apply(),
      `${NS}:entity.location`,
      label,
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: `${NS}:entity.party` },
        reference: { label: 'Product', target: `${NS}:entity.item` },
        stock: 'demandAndTake',
        invoice: {
          label: label + ' bill',
          amountLabel: 'Charge',
          prefix: label.slice(0, 2).toUpperCase(),
        },
      },
    ) as { patches: unknown[] } | null;
    assert.ok(change, label + ' was not drafted');
    chain.push(
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    );
  }
  chain.push(
    ...([['lets', 'Rented unit', 'units'], ...(more.links ?? [])] as const).map(
      ([from, label, to]) => ({
        kind: 'addLink',
        entity: entity(from),
        label,
        target: entity(to),
        required: false,
      }),
    ),
    ...['units', 'lets', ...(more.costs ?? [])].map((local) => ({
      kind: 'declareJournalCostObject',
      entityId: entity(local),
    })),
  );
  const before = apply() as never;
  const resources = bookableResourceTargets(before);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: entity('units') },
  });
  chain.push(
    resource,
    ...['lets', ...(more.books ?? [])].map((local) =>
      draftBookingSlot(
        resources,
        bookingOwnerTargets(before),
        {
          kind: 'declareBookingSlot',
          bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(local),
            resourceEntityId: entity('units'),
            role: 'unit',
            roleLabel: 'Unit',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
          },
        },
        [resource],
      ),
    ),
  );
  const authored = apply();
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

/** What the tests do with lets and units, each as an ordinary invocation. */
export function letsWorld(world: World, admin: pg.Pool) {
  const make = async (
    local: string,
    name: string,
    links: Record<string, string> = {},
  ) => (await world.create('custom_' + local, { name }, links)).recordId;
  const command = async (
    let_: string,
    verb: string,
    args: Record<string, ImmutableJsonValue>,
  ) =>
    (
      await world.invoke('custom_lets_unit_' + verb, {
        recordId: let_,
        expectedRevision: (await world.read('custom_lets', let_)).revision,
        arguments: args,
      })
    ).capabilityResult as { bookingId: string; revision: number };
  const book = async (let_: string, unit: string, from: string, to: string) => {
    const held = await command(let_, 'hold', {
      resourceId: unit,
      quantity: '1',
      interval: interval(from, to),
    });
    return command(let_, 'confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
  };
  const figures = (unit: string) =>
    run(world, (view) =>
      world.runtime.linkedFigures(view, COMPANY, {
        entityId: entity('units'),
        recordId: unit,
      }),
    );
  /** The booking engine's own clock, from now on `minutes` into a booking. */
  const clock = async (bookingId: string) => {
    const {
      rows: [agreed],
    } = await admin.query<{ at: Date }>(
      'SELECT lower(agreed_interval) AS at FROM platform.booking_commitments WHERE booking_id=$1',
      [bookingId],
    );
    const at = (minutes: number) =>
      new Date(agreed!.at.getTime() + minutes * 60_000).toISOString();
    await admin.query(
      'CREATE TABLE IF NOT EXISTS public.booking_test_clock(instant timestamptz NOT NULL)',
    );
    const set = async (minutes: number) => {
      await admin.query('DELETE FROM public.booking_test_clock');
      await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
        at(minutes),
      ]);
    };
    await set(10);
    await admin.query(
      'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
    );
    return { at, set };
  };
  return { make, command, book, figures, clock };
}
