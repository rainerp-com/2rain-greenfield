/**
 * PICK-LIST-1: the company that `pick-sheet` and `pick-sheet-lots` ask about, a
 * distributor's orders and its kits to build, for each file one of its own. Its
 * changes go live as one: what is asked is the design they lead to.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { pickListUrl, PICKS, TAKES_BUTTON } from './daily-stock-world.js';
import {
  ent,
  fld,
  hostChange,
  lineStockMember,
  op,
  rel,
} from './line-stock-fixture.js';
import { MANAGER, NS, prepareLineStockWorld } from './line-stock-world.js';
import { lotButtons } from './lot-press.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { itemsOf } from './tracked-documents.js';

export const MONDAY = '2027-05-03';
export const TUESDAY = '2027-05-04';
type Values = Record<string, ImmutableJsonValue>;

const KIT = { label: 'Kit build', unit: true };
const dated = (label: string) => ({
  kind: 'addField',
  entity: ent(label),
  field: { label: 'Needed by', type: 'date' },
});
const design = () => ({
  kind: 'changeSet',
  patches: [
    PICKS,
    TAKES_BUTTON(),
    ...lotButtons().patches,
    ...hostChange(KIT).patches,
    dated('repair_order'),
    dated('kit_build'),
    {
      kind: 'addField',
      entity: ent('repair_order_lines'),
      field: { label: 'Unit', type: 'text' },
    },
    lineStockMember({ noun: 'parts', unit: true }),
    // Kits are taken for only once they are begun; the company has them
    // picked before that.
    lineStockMember(
      { ...KIT, noun: 'parts' },
      {
        take: {
          when: 'button',
          inStates: [`${NS}state.custom_kit_build_parts_used`],
        },
        // Begun, it holds its parts.
        hold: {
          on: [op('kit_build_action_parts_used')],
          releaseOn: [
            op('kit_build_action_cancel'),
            op('kit_build_action_invoice'),
            op('kit_build_action_reopen'),
          ],
        },
      },
    ),
  ],
});

async function pickSheetCompany(
  {
    connection,
    pool,
  }: Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0],
  slug: string,
  first: readonly unknown[],
) {
  const w = await prepareLineStockWorld(connection, pool, slug, {
    lineStock: false,
    before: [...first, design()],
  });
  /** The server's own login, for the reads asked beside the pages. */
  const runtimePool = new pg.Pool({
    host: String(connection.host),
    port: Number(connection.port),
    database: String(connection.database),
    user: 'north_star_runtime',
  });
  const close = async () => {
    await runtimePool.end();
    await w.close();
  };
  try {
    const { world, succeeded, baseUnit: EA } = w;
    const base = w.app.baseUrl;
    const scope = {
      tenantId: w.app.runtime.identity.tenantId,
      environmentId: w.app.runtime.identity.environmentId,
    };
    await w.reloadPlan();
    const place = (await world.read('location', w.van)).values;
    const placeNamed = async (name: string) => {
      const recordId = randomUUID();
      succeeded(
        await world.invoke('location_create', {
          recordId,
          values: {
            ...(Object.fromEntries(
              Object.entries(place).filter(([, value]) => value !== null),
            ) as Values),
            [`${NS}field.location_code`]: name,
            [`${NS}field.location_name`]: name,
          },
          relations: {},
        }),
      );
      return recordId;
    };
    const [north, south] = [
      await placeNamed('North'),
      await placeNamed('South'),
    ];
    const item = itemsOf(w);
    /** Goods without a number, at one place. */
    const goods = async (name: string, qty: string, at = north) => {
      const id = await item('none', name);
      const recordId = randomUUID();
      const now = new Date().toISOString();
      await world.create(
        'inventory_transaction',
        {
          actor_id: 'fixture',
          effective_at: now,
          recorded_at: now,
          reason_code: 'SETUP',
          reason_narrative: `Opening balance ${name}`,
          source_id: recordId,
          source_type: 'inventoryTransaction',
          state: `${NS}option.inventory_transaction_state_draft`,
          type: `${NS}option.inventory_transaction_type_adjustment`,
        },
        {},
        recordId,
      );
      await world.create(
        'inventory_transaction_line',
        {
          item_id: id,
          to_location_id: at,
          line_number: '1',
          quantity: qty,
          unit_id: EA,
        },
        { transaction: recordId },
      );
      succeeded(
        await world.invoke('inventory_transaction_post', {
          recordId,
          expectedRevision: 1,
        }),
      );
      return id;
    };
    const make = async (
      type: 'repair_order' | 'kit_build',
      name: string,
      day: string | null,
      lines: readonly (readonly [item: string, qty: string, unit?: string])[],
      at: string | null = north,
    ) => {
      const recordId = randomUUID();
      succeeded(
        await world.invoke(`custom_${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [fld(`${type}_name`)]: name,
            ...(day && { [fld(`${type}_needed_by`)]: day }),
          },
          relations: at ? { [rel(`${type}_take_from`)]: at } : {},
        }),
      );
      const lineIds: string[] = [];
      for (const [index, [id, qty, unit]] of lines.entries()) {
        const lineId = randomUUID();
        lineIds.push(lineId);
        succeeded(
          await world.invoke(`custom_${type}_lines_create`, {
            recordId: lineId,
            legalEntityId: COMPANY,
            values: {
              [fld(`${type}_lines_line_number`)]: String(index + 1),
              [fld(`${type}_lines_qty`)]: qty,
              ...(unit && { [fld(`${type}_lines_unit`)]: unit }),
            },
            relations: {
              [rel(`${type}_lines_parent`)]: recordId,
              [rel(`${type}_lines_item`)]: id,
            },
          }),
        );
      }
      return { recordId, lineIds };
    };
    const move = async (type: string, name: string, recordId: string) =>
      succeeded(
        await world.invoke(`custom_${type}_action_${name}`, {
          recordId,
          expectedRevision: (await world.read(`custom_${type}`, recordId))
            .revision,
        } as Values),
      );
    const page = async (
      asked: Parameters<typeof pickListUrl>[1] = {},
      cookie = MANAGER.headers.cookie,
    ) => {
      const response = await fetch(pickListUrl(base, asked), {
        headers: { cookie },
      });
      return { status: response.status, html: await response.text() };
    };
    const day = { from: MONDAY, to: MONDAY };
    const STAGES = {
      stages: [`${NS}state.custom_repair_order_open`],
      by: fld('repair_order_needed_by'),
    };
    const KITS = {
      stages: [`${NS}state.custom_kit_build_open`],
      by: fld('kit_build_needed_by'),
    };

    return {
      w,
      pool,
      runtimePool,
      world,
      succeeded,
      EA,
      base,
      scope,
      north,
      south,
      item,
      goods,
      make,
      move,
      page,
      day,
      STAGES,
      KITS,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
export type PickSheetCompany = Awaited<ReturnType<typeof pickSheetCompany>>;

export const withPickSheet = (
  slug: string,
  run: (company: PickSheetCompany) => Promise<void>,
  /** Changes that go live before the ones of this world. */
  first: readonly unknown[] = [],
) =>
  withEphemeralPostgres(
    slug,
    async (database) => {
      const company = await pickSheetCompany(database, slug, first);
      try {
        await run(company);
      } finally {
        await company.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
