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
    // The two columns that the plan has beside a trip.
    {
      kind: 'saveListView',
      surface: at('surface', 'runs_list'),
      label: 'What does not hold',
      columns: [
        at('list_column', 'runs_list_name'),
        'northstar.routes:figure.holds_custom_drops',
        'northstar.routes:figure.latest_custom_drops',
      ],
      sort: [],
      filters: [],
    },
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
    company: string = COMPANY,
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
    company: string = COMPANY,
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
  /** Where a record is stored, and its columns with what they hold. */
  const stored = async (id: string) => {
    const { rows: tables } = await w.admin.query<{ name: string; id: string }>(
      `SELECT DISTINCT t.tablename AS name, k.attname AS id
         FROM pg_tables t
         JOIN pg_index i ON i.indrelid = ('north_star_module.' || quote_ident(t.tablename))::regclass AND i.indisprimary
         JOIN pg_attribute k ON k.attrelid = i.indrelid AND k.attnum = ANY(i.indkey)
          AND k.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')
        WHERE t.schemaname = 'north_star_module'`,
    );
    for (const table of tables) {
      const { rows: found } = await w.admin.query<Row>(
        `SELECT * FROM north_star_module."${table.name}" WHERE "${table.id}"::text = $1`,
        [id],
      );
      if (found[0]) return { ...table, row: found[0] };
    }
    throw new Error('the record is stored nowhere');
  };
  /** So many more trips like this one, each with so many stops like that one,
   * whose turn is 777. */
  const many = async (
    tripId: string,
    stopId: string,
    n: number,
    each: number,
  ) => {
    const [trip, stop] = [await stored(tripId), await stored(stopId)];
    const names = async (table: string) =>
      (
        await w.admin.query<{ c: string }>(
          `SELECT attname::text AS c FROM pg_attribute
            WHERE attrelid = ('north_star_module.' || quote_ident($1))::regclass
              AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
          [table],
        )
      ).rows.map(({ c }) => c);
    const link = Object.entries(stop.row).find(([, v]) => v === tripId)![0];
    const turn = Object.entries(stop.row).find(
      ([, v]) => String(v) === '777',
    )![0];
    const copy = async (
      { name, id }: { name: string; id: string },
      from: string,
      own: Record<string, string>,
    ) => {
      const columns = await names(name);
      return `INSERT INTO north_star_module."${name}" (${columns.map((c) => `"${c}"`).join(',')})
              SELECT ${columns.map((c) => own[c] ?? `r."${c}"`).join(',')}
                FROM ${from} CROSS JOIN north_star_module."${name}" r WHERE r."${id}" = $1`;
    };
    const client = await w.admin.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      await client.query('DROP TABLE IF EXISTS made_trips');
      await client.query(
        `CREATE TEMP TABLE made_trips AS SELECT gen_random_uuid() AS id FROM generate_series(1, ${String(n)})`,
      );
      await client.query(
        await copy(trip, 'made_trips m', { [trip.id]: 'm.id' }),
        [tripId],
      );
      await client.query(
        await copy(
          stop,
          `made_trips m CROSS JOIN generate_series(1, ${String(each)}) s(n)`,
          { [stop.id]: 'gen_random_uuid()', [link]: 'm.id', [turn]: 's.n' },
        ),
        [stopId],
      );
      await client.query(`ANALYZE north_star_module."${trip.name}"`);
      await client.query(`ANALYZE north_star_module."${stop.name}"`);
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  return { ...w, rows, make, edit, day, stored, many };
}
export type PlaceWorld = Awaited<ReturnType<typeof placeWorld>>;
export { ROUTE, COMPANY };
