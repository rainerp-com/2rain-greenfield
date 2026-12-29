/** ROUTES-3A on PostgreSQL: a company with two trades and one made-up type, all
 * from Customize, and people who may not read some part of it. */
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import { ROUTE } from '../../packages/canonical-model/src/route-source.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  at,
  HAULAGE,
  local,
  MADE_UP,
  names,
  placeDesign,
  REPAIRS,
  type PlaceTrade,
} from './place-plan-fixture.js';
import { roleReadsRelease } from './role-reads-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import { readSourceView } from './source-lists.js';
import type { Person } from './time-clock-world.js';

type Row = Record<string, unknown>;
/** So many km east of the middle of nowhere. */
export const pinned = (km: number) => ({
  schemaVersion: 'northstar.address-value/v1',
  text: `Mile post ${String(km)}`,
  pin: {
    kind: 'user',
    latitude: '0',
    longitude: ((km * 1000 * 180) / (6_371_008.8 * Math.PI)).toFixed(8),
  },
});
export const moment = (civil: string) => ({
  schemaVersion: DATE_TIME_VALUE_VERSION,
  civil,
});
const role = (roleKey: string) => (authored: Row) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label: roleKey,
    applicationPermissions: (authored.permissions as Row[])
      .map((one) => String(one.permissionId))
      .filter((id) => id.includes(':permission.custom_')),
  },
});
const drops = names(HAULAGE);
/** Each is kept from one field, or from the list of what carries. */
export const KEPT = {
  weight: 'no-weight',
  minutes: 'no-minutes',
  vehicle: 'no-vehicle',
} as const;
const hides = (roleKey: string, entity: string, ...hiddenFields: string[]) => ({
  kind: 'declareRoleReads',
  roleKey,
  entity,
  hiddenFields,
});
export const placeRelease = (...more: readonly unknown[]) =>
  roleReadsRelease(
    ...[HAULAGE, REPAIRS, MADE_UP].flatMap(placeDesign),
    ...Object.values(KEPT).map(role),
    hides(
      KEPT.weight,
      at('entity', 'diggers'),
      at('field', 'diggers_own_weight'),
    ),
    hides(KEPT.minutes, drops.stopType, drops.stop('Takes')),
    ...more,
  );

/** A whole number is written as text, as every form writes it. */
const typed = (value: unknown) =>
  typeof value === 'number' ? String(value) : value;
const column = (id: string) => id.split(':column.')[1]!;
export async function placeWorld(name: string, release = placeRelease()) {
  const w = await roleReadsWorldOf(name, release);
  /** The rows of a trade's list, by short names, as this person reads them. */
  const rows = async (
    trade: PlaceTrade,
    who: Person = w.ana,
    company = COMPANY,
    view = 'All',
  ) => {
    const answer = await w.run(who.actor, (request) =>
      readSourceView(
        w.world.runtime.queryGateway,
        request,
        at('surface', `${local(trade.stop)}_order_and_times_list`),
        view,
        company,
      ),
    );
    return {
      partly: answer.partly,
      rows: answer.rows.map(({ recordId, values, text }) => ({
        recordId,
        ...Object.fromEntries(
          Object.entries(values).map(([id, value]) => [column(id), value]),
        ),
        text: Object.fromEntries(
          Object.entries(text).map(([id, value]) => [column(id), value]),
        ),
      })) as (Row & {
        recordId: string;
        text: Record<string, string | null>;
      })[],
    };
  };
  const make = (
    type: string,
    values: Row,
    links: Record<string, string> = {},
    who: Person = w.ana,
    company = COMPANY,
  ) =>
    w.made(
      `custom_${local(type)}`,
      Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, typed(value)]),
      ),
      links,
      who,
      company,
    );
  const edit = (type: string, id: string, patch: Row, who: Person = w.ana) =>
    w.act(who, `custom_${local(type)}`, 'update', id, {
      patch: Object.fromEntries(
        Object.entries(patch).map(([key, value]) => [
          at('field', `${local(type)}_${key}`),
          typed(value),
        ]),
      ),
    });
  /** The company's day as it is now, and one some days on. */
  const day = async (add = 0) =>
    (
      await w.admin.query<{ day: string }>(
        `SELECT to_char((clock_timestamp() AT TIME ZONE c.time_zone)::date + $1::int, 'YYYY-MM-DD') AS day
           FROM platform.business_calendar_versions c LIMIT 1`,
        [add],
      )
    ).rows[0]!.day;
  return { ...w, rows, make, edit, day };
}
export type PlaceWorld = Awaited<ReturnType<typeof placeWorld>>;
export { ROUTE, COMPANY };
